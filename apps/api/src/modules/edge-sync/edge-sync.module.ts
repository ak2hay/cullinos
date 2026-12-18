import { Module } from "@nestjs/common";
import { WebsocketModule } from "../../websocket/websocket.module";
import { MenuModule } from "../menu/menu.module";
import { OrdersModule } from "../orders/orders.module";
import { EdgeSyncCloudService } from "./edge-sync-cloud.service";
import { EdgeSyncController } from "./edge-sync.controller";
import { EdgeSyncEdgeService } from "./edge-sync-edge.service";
import { EdgeSyncTriggersService } from "./edge-sync-triggers.service";

/** Store server (offline edge) replication. See docs/STORE_SERVER.md. */
@Module({
  imports: [WebsocketModule, OrdersModule, MenuModule],
  controllers: [EdgeSyncController],
  providers: [EdgeSyncTriggersService, EdgeSyncCloudService, EdgeSyncEdgeService],
  exports: [EdgeSyncTriggersService, EdgeSyncCloudService, EdgeSyncEdgeService],
})
export class EdgeSyncModule {}
