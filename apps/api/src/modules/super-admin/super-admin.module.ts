import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { AuthModule } from "../auth/auth.module";
import { WebsocketModule } from "../../websocket/websocket.module";
import { MailModule } from "../mail/mail.module";
import { OrganizationsModule } from "../organizations/organizations.module";
import { SmsModule } from "../sms/sms.module";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { SuperAdminGuard } from "../marketing/guards/super-admin.guard";
import { PlanBootstrapService } from "./plan-bootstrap.service";
import { PlatformTeamController } from "./platform-team.controller";
import { PlatformTeamService } from "./platform-team.service";
import { SuperAdminController } from "./super-admin.controller";
import { SuperAdminService } from "./super-admin.service";

@Module({
  imports: [
    PrismaModule,
    OrganizationsModule,
    SubscriptionsModule,
    MailModule,
    AuthModule,
    WebsocketModule,
    SmsModule,
  ],
  controllers: [SuperAdminController, PlatformTeamController],
  providers: [SuperAdminService, PlatformTeamService, SuperAdminGuard, PlanBootstrapService],
  exports: [SuperAdminService, PlatformTeamService],
})
export class SuperAdminModule {}
