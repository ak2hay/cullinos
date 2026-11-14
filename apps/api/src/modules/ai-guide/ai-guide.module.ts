import { Module } from "@nestjs/common";
import { MenuModule } from "../menu/menu.module";
import { ReportsModule } from "../reports/reports.module";
import { InventoryModule } from "../inventory/inventory.module";
import { StaffModule } from "../staff/staff.module";
import { CouponsModule } from "../coupons/coupons.module";
import { TablesModule } from "../tables/tables.module";
import { OrdersModule } from "../orders/orders.module";
import { PlatformConfigModule } from "../platform-config/platform-config.module";
import { AiGuideController } from "./ai-guide.controller";
import { GroqClient } from "./groq.client";
import { AiRagService } from "./ai-rag.service";
import { AiToolsRegistry } from "./ai-tools.registry";
import { AiApprovalService } from "./ai-approval.service";
import { AiOrchestratorService } from "./ai-orchestrator.service";
import { AiProgressService } from "./ai-progress.service";

@Module({
  imports: [
    PlatformConfigModule,
    MenuModule,
    ReportsModule,
    InventoryModule,
    StaffModule,
    CouponsModule,
    TablesModule,
    OrdersModule,
  ],
  controllers: [AiGuideController],
  providers: [
    GroqClient,
    AiRagService,
    AiToolsRegistry,
    AiApprovalService,
    AiOrchestratorService,
    AiProgressService,
  ],
  exports: [GroqClient, AiRagService],
})
export class AiGuideModule {}
