# Store server (offline mode)

A **store server** is one PC in a restaurant that runs the whole Cullinos ERP locally: the same API, a Postgres database, and the Admin, POS and KDS screens. Every device in the restaurant uses it over the shop network, so billing, the kitchen, the waiter app and the back office keep working when the internet is down. It syncs with the cloud every 15 minutes, and pulls new cloud orders every 30 seconds while online.

```
 Restaurant network (works with no internet)              Cloud
 POS · KDS · Waiter · Admin ──► Store server ──push/pull──► api.cullinos.com
                                (API in edge mode,        every 15 min (pull every 30 s)
                                 Postgres, Redis, nginx)
```

## Setting one up

1. **Cloud (once):** set `EDGE_SYNC_ENABLED=true` in the production `.env` and restart the API. Until then the cloud logs no changes and nothing below works.
2. **Admin → Settings → Devices → Offline store servers:** add a store server, tick the outlets it runs, and copy the token. It is shown once.
3. **Restaurant PC:** install Docker Desktop, copy the `docker/store-server/` folder, and run:

   ```powershell
   powershell -ExecutionPolicy Bypass -File install.ps1
   ```

   The script checks the token with the cloud, writes `.env` with fresh local secrets, and starts the services. On first start the API copies the restaurant's data from the cloud.
4. **Devices** open the address the installer prints:
   - Admin `http://<pc>/`, POS `http://<pc>/pos/`, KDS `http://<pc>/kds/`
   - POS/KDS Desktop: Ctrl+Shift+S, then enter `http://<pc>`
   - Waiter app: "Store server address" on the login screen
5. Allow port 80 through Windows Firewall for the private network. Give the PC a fixed IP (DHCP reservation) so devices keep finding it.

**Images.** By default the installer builds the images from this repo on the PC. For real restaurants, run the **Store server images** workflow (GitHub Actions, manual). Then set `CULLINOS_API_IMAGE` and `CULLINOS_STORE_WEB_IMAGE` in `.env` to the tags it prints, and run `docker login ghcr.io` on the PC with a read-only package token. After that the installer pulls instead of building.

**Updating.** Change the image tags in `.env` and run `install.ps1` again. It keeps the existing secrets, and the API applies database migrations on start. Update the cloud first: a store server must never run a newer schema than the cloud.

## What syncs

The list of synced tables is derived from the Prisma schema (`apps/api/src/modules/edge-sync/sync-tables.ts`), so new tenant tables sync automatically. Each table has an owner:

| Owner | Tables (examples) | On conflict |
|-------|-------------------|-------------|
| **Store** | orders, order items, KOTs, payments, invoices, cash shifts, stock movements, wastage, attendance, audit log | Store wins |
| **Cloud** | organization, subscription, plans, permissions, feature flags | Cloud wins; the store never pushes these |
| **Shared** | menu, prices, recipes, staff, roles, customers, inventory items, suppliers, tables | Latest edit wins |

Every overwritten change is logged in `sync_conflicts` and shown in the Admin panel.

**Never synced:** login sessions, API keys, OTPs, aggregator and payment gateway credentials (`Integration`), and platform, marketing, guest-app and AI data.

## How it works

- **Change log.** A trigger (`cullinos_log_change`) on every synced table writes each insert, update and delete to `sync_changes`. In the cloud it logs only organizations that have an active store server. Rows written by sync are not logged again, so nothing echoes back.
- **Push.** The store sends its changes in order, in batches of 500. For every row the cloud checks the following; rejected rows are logged and acknowledged, so they cannot block sync:
  - the table syncs, and is not cloud-owned
  - the row belongs to the token's organization, directly or through its parent rows
  - it does not take over another organization's row
  - it drops `users.is_super_admin` and `users.platform_role`
- **Pull.** The store applies cloud changes with triggers and foreign-key checks off, so rows can arrive in any order. A bad row is logged and skipped through a per-row savepoint.
- **Errors.** Data errors (constraint violations, bad values) are logged and skipped. Network or database outages stop the batch, and it retries from the last acknowledged change.
- **Long outages.** The cloud keeps 30 days of changes. A store server that was offline longer pushes its own changes first, then copies everything again.

## Bill numbers

While an outlet has a store server, **only the store server issues order numbers and pickup tokens** for it, so there is one gap-free series:

- The cloud gives orders it receives for that outlet (QR, Swiggy/Zomato) a provisional `P-…` number.
- On the next pull (within 30 s while online), the store server assigns the next real number, tells POS/KDS, and syncs the number back.
- Disconnecting the store server in Admin hands numbering back to the cloud.

## Offline behaviour

- **Login.** Staff log in with their password only; the store server skips the email code, which can't be sent offline. The store server is reachable only on the restaurant's network. Cloud login keeps the email code.
- **Works offline:** POS billing with cash or manual card/UPI tenders, KOT and KDS, tables, waiter orders, inventory and recipes, reports on local data, and all Admin back office.
- **Needs internet:** online card/UPI checkout (gateway credentials stay in the cloud), SMS, WhatsApp, email and push, campaigns, the AI guide, and receiving new QR or aggregator orders, which flow down once online.
- **Aggregators.** Accepting, preparing and cancelling on the store reaches UrbanPiper through the cloud after the next push, so it can be up to 15 minutes late. Use **Sync now** in Admin after accepting aggregator orders if the platform needs a fast acknowledgement.
- **Cloud-only jobs.** Customer auto-merge, privacy retention and campaign dispatch run only in the cloud.

## Operations

- **Health:** Admin → Settings → Devices on the store server shows the connection, last sync, changes waiting to send, and recent conflicts, with a **Sync now** button.
- **Logs:** `docker compose logs -f api` in `docker/store-server/`.
- **Backups:** a nightly `pg_dump` goes to `docker/store-server/backups/`, keeping 7 days. Unsynced orders exist only on this PC, so keep the backups folder on a disk that is copied elsewhere. To restore:

  ```
  docker compose exec -T postgres pg_restore -U cullinos -d cullinos --clean < backups/<file>.dump
  ```

- **Replacing the PC:** first let it sync (no changes waiting). Disconnect it in Admin, add a new store server, and install on the new PC; it copies everything from the cloud.
- **Settings:** `EDGE_SYNC_INTERVAL_MS` (default 900000) and `EDGE_PULL_INTERVAL_MS` (default 30000; 0 turns the fast pull off).

## Known limits

- **Clocks.** For shared rows the latest edit wins by each machine's clock, so keep Windows time sync on.
- **Re-copy.** A copy after a long outage does not remove rows deleted in the cloud during that outage.
- **Cloud screens.** Cloud Admin screens show store changes only after the next push. They do not live-update.
- **Global tables.** `RoomType` and `AttendanceShift` have no tenant column, so they come from the cloud only.
