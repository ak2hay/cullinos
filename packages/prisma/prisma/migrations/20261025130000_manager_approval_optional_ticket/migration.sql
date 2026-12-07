-- One manager can finish a request that was waiting on a second approver.
UPDATE "platform_approval_requests"
SET "required_approvals" = 1
WHERE "status" = 'pending' AND "required_approvals" > 1;

-- Tenant access no longer requires a support ticket.
ALTER TABLE "tenant_access_grants" ALTER COLUMN "ticket_id" DROP NOT NULL;
ALTER TABLE "support_login_credentials" ALTER COLUMN "ticket_id" DROP NOT NULL;
