# Cullinos Architecture

Cullinos is a restaurant operating system built as an npm workspaces monorepo orchestrated by Turborepo. A single NestJS API backs multiple client applications (web SPAs, Next.js marketing, Flutter Guest, Electron shells). Production is a self-managed VM running **Docker Compose** behind host nginx, deployed over SSH with the scripts in `scripts/` (see [DEPLOYMENT.md](./DEPLOYMENT.md)); GitHub Actions runs CI and security checks.

Full product/feature catalogue: [PRODUCT.md](./PRODUCT.md).

## High-level topology

```
                    ┌─────────────────────────────────────┐
                    │   VM — Docker Compose (production)  │
                    │  API · PostgreSQL · Redis · web     │
                    │  host nginx · static SPAs · certbot │
                    └──────────────┬──────────────────────┘
                                   │ HTTPS / WebSocket
         ┌─────────────────────────┼─────────────────────────┐
         │                         │                         │
   ┌─────▼─────┐           ┌───────▼───────┐         ┌───────▼───────┐
   │   Admin   │           │  Management   │         │ Super Admin   │
   │  (SPA)    │           │    (SPA)      │         │   (SPA)       │
   └───────────┘           └───────────────┘         └───────────────┘

   ┌──────────────┐  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐
   │ Waiter · POS │  │ KDS · Customer│  │ Marketing    │  │ Guest app    │
   │  (browser /  │  │  (browser)   │  │ (Next.js)    │  │ (Flutter +   │
   │   Electron)  │  │              │  │              │  │  deep links) │
   └──────────────┘  └──────────────┘  └──────────────┘  └──────────────┘
```

## Applications

| App | Package | Port (dev) | Role |
|-----|---------|------------|------|
| API | `@cullinos/api` | 3000 | REST + WebSocket backend |
| Admin | `@cullinos/admin` | 5181 | Owner/manager dashboard + Portal POS |
| Management | `@cullinos/management` | 5182 | Enterprise multi-outlet console |
| Super Admin | `@cullinos/super-admin` | 5183 | Platform tenant + marketing CMS |
| App Ops | `@cullinos/app-ops` | 5184 | Cullinos App ops (users, rich push, marketplace) |
| POS | `@cullinos/pos` | 5173 | Cashier point of sale |
| KDS | `@cullinos/kds` | 5174 | Kitchen display (+ CDS / promo / receipt modes) |
| Cullinos Waiter | Flutter `apps/waiter_mobile` | — | Floor staff Android app (phone + tablet) |
| Cullinos App | Flutter `apps/guest` | — | Marketplace + QR / outlet ordering (Android) |
| Web | `@cullinos/web` | 5180 | Marketing site |
| POS Desktop | `@cullinos/pos-desktop` | — | Windows Electron shell |
| KDS Desktop | `@cullinos/kds-desktop` | — | Windows Electron shell |
| Store server | `docker/store-server/` | 80 | Offline restaurant PC: same API in edge mode + Postgres + Admin/POS/KDS, synced with the cloud ([STORE_SERVER.md](./STORE_SERVER.md)) |

## Shared packages

- **`@cullinos/prisma`** — Prisma schema, migrations, seed data
- **`@cullinos/shared`** — Types, permissions, plan features, marketing copy
- **`@cullinos/auth`** — JWT and password utilities
- **`@cullinos/ui`** — Design tokens consumed by React apps
- **`@cullinos/tax-engine`** — GST tax calculation
- **`@cullinos/integrations`** — Aggregator adapters (Swiggy/Zomato), UrbanPiper client and payload helpers, integration types
- **`@cullinos/sync`** — Cloud sync contracts (used by API)
- **`@cullinos/events`** — Domain event types
- **`@cullinos/ai-contracts`** — AI insight contracts plus Rkyves Grok Bot role/handoff types (`docs/rkyves-team/`)

## Major API domains

| Domain | Examples |
|--------|----------|
| Platform | auth, organizations, outlets, users, subscriptions, platform-config, super-admin, privacy |
| FOH / orders | menu, tables, reservations, orders, pos, kot, kitchen, payments, promo-display |
| Supply | inventory, recipes, purchasing, production, central-kitchen, wastage, erp-export |
| Growth | customers, loyalty, coupons, delivery, promo, sms, feedback, aggregators |
| Guest app | guest auth/profile, marketplace, guest orders, banners, push |
| Hospitality | hospitality guests/rooms/banquets, franchise, storefront, analytics, reports |

## Data flow

1. **Online clients** call `/api/v1/*` with organization-scoped JWTs.
2. **Super admin** uses a separate JWT strategy via `POST /api/v1/super-admin/login`.
3. **POS/KDS** are browser (and optional Electron) apps at `pos.cullinos.com` / `kds.cullinos.com`, connecting to the cloud API.
4. **QR ordering** uses session-based table links: waiter starts session → guest scans QR → items merge into table order → KDS receives KOT via WebSocket.
5. **Guest app** authenticates via phone OTP / Firebase; marketplace and orders hit the same API; FCM delivers push.
6. **Aggregators** (Swiggy / Zomato) connect through UrbanPiper using the restaurant's own credentials (`Integration` provider `urbanpiper`, secrets encrypted). UrbanPiper calls `POST /aggregators/webhooks/urbanpiper/:orgId/{orders,status,rider}` with the `x-aggregator-secret` header. New orders become `draft` prepaid orders (idempotency key `urbanpiper:<id>`) shown in the POS **Online** panel; accepting confirms the order (KOT), rejecting cancels it with an external refund. `OrderStatusNotifier` (orders + KDS) pushes Acknowledged / Food Ready / Dispatched / Cancelled back to UrbanPiper, forward-only and never echoing UrbanPiper-driven cancels. `MenuChangeNotifier` syncs item availability and (debounced) re-pushes the catalogue. Per-order aggregator state lives in `Order.metadata.aggregator`. The older per-provider webhook (`/aggregators/webhooks/:provider/:orgId`) still auto-confirms orders.

7. **Store servers (offline mode)** run the API with `CULLINOS_MODE=edge` on a restaurant PC for one organization. Postgres triggers log row changes to `sync_changes`; the store pushes them to `POST /edge-sync/push` and pulls cloud changes from `GET /edge-sync/pull` every 15 min (pull-only every 30 s), authenticated by a per-store token. The cloud checks every pushed row against the token's organization. While an outlet has a store server, the store issues its order numbers (cloud orders get a provisional `P-` number). Cloud logging is off until `EDGE_SYNC_ENABLED=true`. See [STORE_SERVER.md](./STORE_SERVER.md).

## Multi-tenancy

Each restaurant organization is a tenant. Users, outlets, menus, orders, and inventory are scoped by `organizationId`. Super-admin routes operate across tenants for platform operations (suspend, subscription, health, Guest marketing CMS).

## Infrastructure

- **Local dev:** Docker Compose provides PostgreSQL 16 and Redis 7 (`docker/`).
- **Production:** Self-hosted VM with Docker Compose (`docker-compose.prod.yml`), nginx reverse proxy, Let's Encrypt SSL.
- **CI:** GitHub Actions workflow at `infrastructure/ci/.github/workflows/ci.yml` runs lint, typecheck, and test on PRs.

## Security notes

- Super-admin and tenant auth use separate secrets and guards.
- Desktop apps use `contextIsolation` — no Node APIs in renderer.
- All production secrets live in VM `.env` only (never in frontend bundles).
- Privacy module supports consent, export/erase, and retention workflows.
