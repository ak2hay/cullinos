import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { randomUUID } from "crypto";
import type { Prisma } from "@prisma/client";
import { PrismaService } from "../../prisma/prisma.service";
import { AiToolsRegistry, type ToolContext } from "./ai-tools.registry";
import { hashAction } from "./ai-action-hash";

@Injectable()
export class AiApprovalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tools: AiToolsRegistry,
  ) {}

  private ttlMinutes() {
    const n = Number(process.env.AI_APPROVAL_TTL_MINUTES || 10);
    return Number.isFinite(n) && n > 0 ? n : 10;
  }

  async createPendingFromPreview(input: {
    organizationId: string;
    userId: string;
    conversationId?: string;
    executeToolName: string;
    args: Record<string, unknown>;
    risk: "low" | "medium" | "high" | "read" | "restricted";
    summary: string;
    correlationId: string;
  }) {
    if (input.risk === "restricted") {
      throw new ForbiddenException("This action is not available through AI Guide.");
    }
    const argumentsHash = hashAction(input.executeToolName, input.args);
    const action = await this.prisma.aiAction.create({
      data: {
        organizationId: input.organizationId,
        conversationId: input.conversationId,
        requestedBy: input.userId,
        toolName: input.executeToolName,
        argumentsJson: input.args as Prisma.InputJsonValue,
        argumentsHash,
        riskLevel: input.risk === "read" ? "low" : input.risk,
        status: "pending_approval",
        idempotencyKey: randomUUID(),
        previewSummary: input.summary,
      },
    });
    const approval = await this.prisma.aiApproval.create({
      data: {
        actionId: action.id,
        organizationId: input.organizationId,
        approverUserId: input.userId,
        actionHash: argumentsHash,
        status: "pending",
        expiresAt: new Date(Date.now() + this.ttlMinutes() * 60_000),
      },
    });
    await this.prisma.aiAuditLog.create({
      data: {
        organizationId: input.organizationId,
        actorUserId: input.userId,
        actionId: action.id,
        eventType: "action.proposed",
        beforeSummary: input.summary,
        outcome: "pending_approval",
        correlationId: input.correlationId,
      },
    });
    return { action, approval };
  }

  async approve(actionId: string, ctx: ToolContext) {
    const action = await this.prisma.aiAction.findFirst({
      where: { id: actionId, organizationId: ctx.organizationId },
      include: { approvals: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!action) throw new NotFoundException("Action not found");
    if (action.requestedBy !== ctx.userId) {
      throw new ForbiddenException("Only the requester can approve this AI action in v1.");
    }
    const approval = action.approvals[0];
    if (!approval || approval.status !== "pending") {
      throw new BadRequestException("No pending approval for this action");
    }
    if (approval.expiresAt.getTime() < Date.now()) {
      await this.prisma.$transaction([
        this.prisma.aiApproval.update({
          where: { id: approval.id },
          data: { status: "expired" },
        }),
        this.prisma.aiAction.update({
          where: { id: action.id },
          data: { status: "expired" },
        }),
      ]);
      throw new BadRequestException("Approval expired. Request a fresh preview.");
    }
    const expectedHash = hashAction(action.toolName, action.argumentsJson);
    if (expectedHash !== action.argumentsHash || expectedHash !== approval.actionHash) {
      throw new BadRequestException("Action arguments were altered; approval is invalid.");
    }

    await this.prisma.aiApproval.update({
      where: { id: approval.id },
      data: { status: "approved", approvedAt: new Date() },
    });
    await this.prisma.aiAction.update({
      where: { id: action.id },
      data: { status: "executing" },
    });

    try {
      const result = await this.tools.executeApproved(
        action.toolName,
        action.argumentsJson as Record<string, unknown>,
        ctx,
      );
      await this.prisma.$transaction([
        this.prisma.aiAction.update({
          where: { id: action.id },
          data: {
            status: "succeeded",
            resultJson: result as object,
            executedAt: new Date(),
          },
        }),
        this.prisma.aiApproval.update({
          where: { id: approval.id },
          data: { status: "consumed" },
        }),
        this.prisma.aiAuditLog.create({
          data: {
            organizationId: ctx.organizationId,
            actorUserId: ctx.userId,
            actionId: action.id,
            eventType: "action.executed",
            afterSummary: action.previewSummary,
            outcome: "succeeded",
            correlationId: ctx.correlationId,
          },
        }),
      ]);
      return { status: "succeeded" as const, actionId: action.id, result };
    } catch (err) {
      const message = err instanceof Error ? err.message : "Execution failed";
      await this.prisma.aiAction.update({
        where: { id: action.id },
        data: { status: "failed", resultJson: { error: message } },
      });
      await this.prisma.aiAuditLog.create({
        data: {
          organizationId: ctx.organizationId,
          actorUserId: ctx.userId,
          actionId: action.id,
          eventType: "action.failed",
          outcome: message,
          correlationId: ctx.correlationId,
        },
      });
      throw err;
    }
  }

  async reject(actionId: string, ctx: ToolContext) {
    const action = await this.prisma.aiAction.findFirst({
      where: { id: actionId, organizationId: ctx.organizationId },
      include: { approvals: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!action) throw new NotFoundException("Action not found");
    if (action.requestedBy !== ctx.userId) {
      throw new ForbiddenException("Only the requester can reject this AI action.");
    }
    const approval = action.approvals[0];
    await this.prisma.$transaction([
      this.prisma.aiAction.update({
        where: { id: action.id },
        data: { status: "rejected" },
      }),
      ...(approval
        ? [
            this.prisma.aiApproval.update({
              where: { id: approval.id },
              data: { status: "rejected", rejectedAt: new Date() },
            }),
          ]
        : []),
      this.prisma.aiAuditLog.create({
        data: {
          organizationId: ctx.organizationId,
          actorUserId: ctx.userId,
          actionId: action.id,
          eventType: "action.rejected",
          outcome: "rejected",
          correlationId: ctx.correlationId,
        },
      }),
    ]);
    return { status: "rejected" as const, actionId: action.id };
  }
}
