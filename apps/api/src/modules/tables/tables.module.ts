import { Module, forwardRef } from "@nestjs/common";
import { WebsocketModule } from "../../websocket/websocket.module";
import { OrdersModule } from "../orders/orders.module";
import {
  PublicSessionsController,
  PublicTablesController,
  TablesController,
} from "./tables.controller";
import { ServiceRequestsService } from "./service-requests.service";
import { TableIdleReleaseService } from "./table-idle-release.service";
import { TableSessionExpiryService } from "./table-session-expiry.service";
import { TableSessionsService } from "./table-sessions.service";
import { TablesService } from "./tables.service";

@Module({
  imports: [WebsocketModule, forwardRef(() => OrdersModule)],
  controllers: [TablesController, PublicTablesController, PublicSessionsController],
  providers: [
    TablesService,
    TableSessionsService,
    ServiceRequestsService,
    TableSessionExpiryService,
    TableIdleReleaseService,
  ],
  exports: [TablesService, TableSessionsService, ServiceRequestsService],
})
export class TablesModule {}
