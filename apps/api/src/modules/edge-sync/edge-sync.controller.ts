import { Body, Controller, Delete, Get, Headers, Param, Post, Query } from "@nestjs/common";
import { OrgId, Public } from "../../common/decorators";
import { RequirePermissions } from "../../common/decorators/permissions.decorator";
import { isEdge } from "./edge-config";
import { EdgeSyncCloudService } from "./edge-sync-cloud.service";
import { EdgeSyncEdgeService } from "./edge-sync-edge.service";
import type { WireChange } from "./sync-apply";

/** Cloud endpoints. Admin routes use the staff JWT; device routes use x-store-token. */
@Controller("edge-sync")
export class EdgeSyncController {
  constructor(
    private cloud: EdgeSyncCloudService,
    private edge: EdgeSyncEdgeService,
  ) {}

  /** On a store server: sync health. In the cloud: just says this is not a store server. */
  @Get("status")
  @RequirePermissions("settings:read")
  status() {
    return isEdge() ? this.edge.status() : { storeServer: false };
  }

  @Post("sync-now")
  @RequirePermissions("settings:update")
  syncNow() {
    return this.edge.syncNow("full");
  }

  @Get("store-servers")
  @RequirePermissions("settings:read")
  list(@OrgId() orgId: string) {
    return this.cloud.list(orgId);
  }

  @Post("store-servers")
  @RequirePermissions("settings:update")
  register(@OrgId() orgId: string, @Body() body: { name?: string; outletIds?: string[] }) {
    return this.cloud.register(orgId, body ?? {});
  }

  @Delete("store-servers/:id")
  @RequirePermissions("settings:update")
  revoke(@OrgId() orgId: string, @Param("id") id: string) {
    return this.cloud.revoke(orgId, id);
  }

  @Public()
  @Post("push")
  async push(@Headers("x-store-token") token: string | undefined, @Body() body: { changes?: WireChange[] }) {
    return this.cloud.push(await this.cloud.authenticate(token), body?.changes ?? []);
  }

  @Public()
  @Get("pull")
  async pull(@Headers("x-store-token") token: string | undefined, @Query("since") since?: string) {
    return this.cloud.pull(await this.cloud.authenticate(token), since);
  }

  /** Installer: which organization and outlets this token belongs to. */
  @Public()
  @Get("whoami")
  async whoami(@Headers("x-store-token") token: string | undefined) {
    const s = await this.cloud.authenticate(token);
    return { id: s.id, name: s.name, organizationId: s.organizationId, outletIds: s.outletIds };
  }

  @Public()
  @Get("cursor")
  async cursor(@Headers("x-store-token") token: string | undefined) {
    await this.cloud.authenticate(token);
    return this.cloud.cursor();
  }

  @Public()
  @Get("snapshot")
  async snapshot(
    @Headers("x-store-token") token: string | undefined,
    @Query("table") table?: string,
    @Query("after") after?: string,
  ) {
    const server = await this.cloud.authenticate(token);
    return table ? this.cloud.snapshot(server, table, after) : this.cloud.tableList();
  }
}
