import { Module, NestModule, MiddlewareConsumer } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { ThrottlerStorageRedisService } from "@nest-lab/throttler-storage-redis";
import { RedisModule } from "./common/redis/redis.module";
import { PosthogModule } from "./common/posthog/posthog.module";
import { RedisService } from "./common/redis/redis.service";
import { SecurityHeadersMiddleware } from "./common/security-headers.middleware";
import { PortalContextMiddleware } from "./common/portal-context";
import { PrismaModule } from "./prisma/prisma.module";
import { PlatformConfigModule } from "./modules/platform-config/platform-config.module";
import { AuthModule } from "./modules/auth/auth.module";
import { PlatformIamModule } from "./modules/platform-iam/platform-iam.module";
import { PlatformApprovalsModule } from "./modules/platform-approvals/platform-approvals.module";
import { PlatformSupportModule } from "./modules/platform-support/platform-support.module";
import { PlatformPeopleModule } from "./modules/platform-people/platform-people.module";
import { PlatformSecurityModule } from "./modules/platform-security/platform-security.module";
import { PlatformReportsModule } from "./modules/platform-reports/platform-reports.module";
import { OrganizationsModule } from "./modules/organizations/organizations.module";
import { BrandsModule } from "./modules/brands/brands.module";
import { OutletsModule } from "./modules/outlets/outlets.module";
import { UsersModule } from "./modules/users/users.module";
import { RolesModule } from "./modules/roles/roles.module";
import { AuditModule } from "./modules/audit/audit.module";
import { SubscriptionsModule } from "./modules/subscriptions/subscriptions.module";
import { MenuModule } from "./modules/menu/menu.module";
import { TablesModule } from "./modules/tables/tables.module";
import { OrdersModule } from "./modules/orders/orders.module";
import { PosModule } from "./modules/pos/pos.module";
import { KotModule } from "./modules/kot/kot.module";
import { KitchenModule } from "./modules/kitchen/kitchen.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { BillingModule } from "./modules/billing/billing.module";
import { TaxModule } from "./modules/tax/tax.module";
import { InventoryModule } from "./modules/inventory/inventory.module";
import { RecipesModule } from "./modules/recipes/recipes.module";
import { PurchasingModule } from "./modules/purchasing/purchasing.module";
import { WastageModule } from "./modules/wastage/wastage.module";
import { CustomersModule } from "./modules/customers/customers.module";
import { LoyaltyModule } from "./modules/loyalty/loyalty.module";
import { CouponsModule } from "./modules/coupons/coupons.module";
import { DeliveryModule } from "./modules/delivery/delivery.module";
import { GuestsModule } from "./modules/guests/guests.module";
import { RoomsModule } from "./modules/rooms/rooms.module";
import { BanquetsModule } from "./modules/banquets/banquets.module";
import { FranchiseModule } from "./modules/franchise/franchise.module";
import { HospitalityModule } from "./modules/hospitality/hospitality.module";
import { StorefrontModule } from "./modules/storefront/storefront.module";
import { StaffModule } from "./modules/staff/staff.module";
import { ReportsModule } from "./modules/reports/reports.module";
import { AnalyticsModule } from "./modules/analytics/analytics.module";
import { InsightsModule } from "./modules/insights/insights.module";
import { SuperAdminModule } from "./modules/super-admin/super-admin.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { IntegrationsModule } from "./modules/integrations/integrations.module";
import { DevicesModule } from "./modules/devices/devices.module";
import { SyncModule } from "./modules/sync/sync.module";
import { EdgeSyncModule } from "./modules/edge-sync/edge-sync.module";
import { WebsocketModule } from "./websocket/websocket.module";
import { InternalModule } from "./modules/internal/internal.module";
import { MarketingModule } from "./modules/marketing/marketing.module";
import { EventsModule } from "./modules/events/events.module";
import { HappyHoursModule } from "./modules/happy-hours/happy-hours.module";
import { AiGuideModule } from "./modules/ai-guide/ai-guide.module";
import { ProductionModule } from "./modules/production/production.module";
import { CentralKitchenModule } from "./modules/central-kitchen/central-kitchen.module";
import { StorageModule } from "./modules/storage/storage.module";
import { PromoModule } from "./modules/promo/promo.module";
import { PrivacyModule } from "./modules/privacy/privacy.module";
import { GuestModule } from "./modules/guest/guest.module";
import { AggregatorsModule } from "./modules/aggregators/aggregators.module";
import { ErpExportModule } from "./modules/erp-export/erp-export.module";
import { ReservationsModule } from "./modules/reservations/reservations.module";
import { FeedbackModule } from "./modules/feedback/feedback.module";
import { PromoDisplayModule } from "./modules/promo-display/promo-display.module";
import { WalletModule } from "./modules/wallet/wallet.module";
import { HealthController } from "./health.controller";
import { GeoController } from "./modules/geo/geo.controller";

@Module({
  imports: [
    RedisModule,
    PosthogModule,
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: 60_000, limit: 120 }],
        storage: redis.client ? new ThrottlerStorageRedisService(redis.client) : undefined,
      }),
    }),
    PrismaModule,
    PlatformConfigModule,
    StorageModule,
    PlatformIamModule,
    PlatformApprovalsModule,
    AuthModule,
    PlatformSupportModule,
    PlatformPeopleModule,
    PlatformSecurityModule,
    PlatformReportsModule,
    OrganizationsModule,
    BrandsModule,
    OutletsModule,
    UsersModule,
    RolesModule,
    AuditModule,
    SubscriptionsModule,
    MenuModule,
    TablesModule,
    OrdersModule,
    PosModule,
    KotModule,
    KitchenModule,
    PaymentsModule,
    BillingModule,
    TaxModule,
    InventoryModule,
    RecipesModule,
    PurchasingModule,
    WastageModule,
    CustomersModule,
    LoyaltyModule,
    CouponsModule,
    DeliveryModule,
    GuestsModule,
    RoomsModule,
    BanquetsModule,
    FranchiseModule,
    HospitalityModule,
    StorefrontModule,
    StaffModule,
    ReportsModule,
    AnalyticsModule,
    InsightsModule,
    SuperAdminModule,
    NotificationsModule,
    IntegrationsModule,
    DevicesModule,
    SyncModule,
    EdgeSyncModule,
    WebsocketModule,
    InternalModule,
    MarketingModule,
    EventsModule,
    HappyHoursModule,
    AiGuideModule,
    ProductionModule,
    CentralKitchenModule,
    PromoModule,
    PrivacyModule,
    GuestModule,
    AggregatorsModule,
    ErpExportModule,
    ReservationsModule,
    FeedbackModule,
    PromoDisplayModule,
    WalletModule,
  ],
  controllers: [HealthController, GeoController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer) {
    consumer.apply(SecurityHeadersMiddleware, PortalContextMiddleware).forRoutes("*");
  }
}
