import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from "@nestjs/websockets";
import { JwtService } from "@nestjs/jwt";
import { Logger } from "@nestjs/common";
import { Server, Socket } from "socket.io";
import { PrismaService } from "../prisma/prisma.service";
import { parseCorsOrigins, socketIoCorsConfig } from "../common/cors.util";
import { type StaffAccessPayload, verifyStaffAccessToken } from "../common/access-token.util";

type SocketUser = {
  userId: string;
  organizationId: string;
  isSuperAdmin: boolean;
};

function resolveAllowedOrigins(): string[] {
  const configured = parseCorsOrigins(process.env.CORS_ORIGINS);
  if (configured.length > 0) return configured;
  if (process.env.NODE_ENV === "production") return [];
  return [
    "http://localhost:5173",
    "http://localhost:5174",
    "http://localhost:5177",
    "http://localhost:5178",
    "http://localhost:5180",
    "http://localhost:5183",
    "http://127.0.0.1:5173",
    "http://127.0.0.1:5174",
  ];
}

@WebSocketGateway({
  cors: socketIoCorsConfig(new Set(resolveAllowedOrigins())),
})
export class WebsocketGateway implements OnGatewayConnection, OnGatewayInit {
  private readonly logger = new Logger(WebsocketGateway.name);

  @WebSocketServer()
  server!: Server;

  constructor(
    private jwt: JwtService,
    private prisma: PrismaService,
  ) {}

  afterInit(server: Server) {
    const origins = resolveAllowedOrigins();
    server.engine.on("initial_headers", (_headers, req) => {
      void req;
    });
    this.logger.log(`WebSocket CORS origins: ${origins.join(", ") || "(none)"}`);
  }

  async handleConnection(client: Socket) {
    try {
      const token = this.extractToken(client);
      if (!token) {
        client.emit("error", { message: "Missing authentication token" });
        client.disconnect(true);
        return;
      }

      const payload = verifyStaffAccessToken(this.jwt, token);
      if (!payload) {
        client.emit("error", { message: "Invalid token" });
        client.disconnect(true);
        return;
      }
      const block = await this.sessionBlock(payload);
      if (block) {
        client.emit("error", {
          code: block === "suspended" ? "organization_suspended" : "session_revoked",
          message: block === "suspended" ? "This restaurant is suspended" : "Session revoked",
        });
        client.disconnect(true);
        return;
      }

      const user: SocketUser = {
        userId: payload.sub,
        organizationId: payload.organizationId,
        isSuperAdmin: Boolean(payload.isSuperAdmin),
      };
      (client.data as { user?: SocketUser }).user = user;
    } catch (err) {
      // Token problems return above; a throw here is the server itself (DB/Redis not ready
      // during a deploy). Say so, so clients retry instead of asking staff to sign in again.
      this.logger.warn(`WebSocket handshake failed: ${String(err)}`);
      client.emit("error", { message: "Temporarily unavailable", retry: true });
      client.disconnect(true);
    }
  }

  @SubscribeMessage("join_outlet")
  async handleJoinOutlet(
    @ConnectedSocket() client: Socket,
    @MessageBody() outletId: string,
  ) {
    const user = this.requireUser(client);
    if (!user || !outletId) return;

    const allowed = await this.canJoinOutlet(user, outletId);
    if (!allowed) {
      client.emit("error", { message: "Not allowed to join outlet room" });
      return;
    }
    await client.join(`outlet:${outletId}`);
  }

  @SubscribeMessage("leave_outlet")
  handleLeaveOutlet(
    @ConnectedSocket() client: Socket,
    @MessageBody() outletId: string,
  ) {
    if (outletId) void client.leave(`outlet:${outletId}`);
  }

  @SubscribeMessage("join_org")
  async handleJoinOrg(
    @ConnectedSocket() client: Socket,
    @MessageBody() _orgId: string,
  ) {
    const user = this.requireUser(client);
    if (!user) return;
    // Always join the token organization — never trust client-supplied org IDs.
    await client.join(`org:${user.organizationId}`);
  }

  emitToOutlet(outletId: string, event: string, data: unknown) {
    this.server?.to(`outlet:${outletId}`).emit(event, data);
    const legacy = event.replace(".", ":");
    if (legacy !== event) {
      this.server?.to(`outlet:${outletId}`).emit(legacy, data);
    }
  }

  emitToOrg(orgId: string, event: string, data: unknown) {
    this.server?.to(`org:${orgId}`).emit(event, data);
  }

  /** Kick staff sockets for a tenant that was just suspended. */
  disconnectOrganization(orgId: string) {
    const sockets = this.server?.sockets?.sockets;
    if (!sockets) return;
    for (const socket of sockets.values()) {
      const user = (socket.data as { user?: SocketUser }).user;
      if (!user || user.isSuperAdmin || user.organizationId !== orgId) continue;
      socket.emit("error", {
        code: "organization_suspended",
        message: "This restaurant is suspended",
      });
      socket.disconnect(true);
    }
  }

  private extractToken(client: Socket): string | null {
    const authToken = (client.handshake.auth as { token?: unknown } | undefined)?.token;
    if (typeof authToken === "string" && authToken.trim()) {
      return authToken.trim();
    }

    const header = client.handshake.headers.authorization;
    if (typeof header === "string" && header.startsWith("Bearer ")) {
      return header.slice(7).trim();
    }

    return null;
  }

  /** Same checks as AccountStatusGuard. Org block is reported before a token bump. */
  private async sessionBlock(payload: StaffAccessPayload): Promise<"revoked" | "suspended" | null> {
    const row = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      select: {
        status: true,
        tokenVersion: true,
        organizationId: true,
        isSuperAdmin: true,
        organization: { select: { status: true } },
      },
    });
    if (!row || row.status !== "active") return "revoked";
    if (!row.isSuperAdmin) {
      const blocked =
        row.organizationId !== payload.organizationId ||
        row.organization.status === "suspended" ||
        row.organization.status === "cancelled";
      if (blocked) return "suspended";
    }
    if ((payload.tv ?? 0) !== row.tokenVersion) return "revoked";
    return null;
  }

  private requireUser(client: Socket): SocketUser | null {
    const user = (client.data as { user?: SocketUser }).user;
    if (!user) {
      client.emit("error", { message: "Unauthorized" });
      client.disconnect(true);
      return null;
    }
    return user;
  }

  private async canJoinOutlet(user: SocketUser, outletId: string): Promise<boolean> {
    const outlet = await this.prisma.outlet.findFirst({
      where: {
        id: outletId,
        ...(user.isSuperAdmin ? {} : { organizationId: user.organizationId }),
      },
      select: { id: true, organizationId: true },
    });
    if (!outlet) return false;
    if (user.isSuperAdmin) return true;

    if (outlet.organizationId !== user.organizationId) return false;

    const outletAssignments = await this.prisma.outletUser.count({
      where: { userId: user.userId },
    });

    // No outlet assignments → org-wide access (owners / unscoped staff).
    if (outletAssignments === 0) return true;

    const membership = await this.prisma.outletUser.findUnique({
      where: {
        userId_outletId: { userId: user.userId, outletId },
      },
      select: { id: true },
    });
    return Boolean(membership);
  }
}
