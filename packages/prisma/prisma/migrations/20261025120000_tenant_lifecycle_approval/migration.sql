-- One maker-checker definition for suspend, reactivate, and employee onboarding.
-- Existing rows are updated because seedDefaults never overwrites a policy.
INSERT INTO "platform_approval_policies" (
  "id", "action_key", "name", "description", "required_approvals",
  "approver_role_keys", "approver_team_ids", "block_self_approval",
  "expiry_hours", "is_active", "created_at", "updated_at"
) VALUES
  (
    'pol_tenants_suspend',
    'tenants.suspend',
    'Suspend tenant',
    'Blocks every login for the tenant.',
    1,
    ARRAY['owner', 'support']::text[],
    ARRAY[]::text[],
    true,
    24,
    true,
    NOW(),
    NOW()
  ),
  (
    'pol_tenants_reactivate',
    'tenants.reactivate',
    'Reactivate tenant',
    'Turns a suspended restaurant back on. Same approvers as suspend.',
    1,
    ARRAY['owner', 'support']::text[],
    ARRAY[]::text[],
    true,
    24,
    true,
    NOW(),
    NOW()
  ),
  (
    'pol_team_invite',
    'team.invite',
    'Onboard employee',
    'Invites a platform employee. Same approvers as suspend.',
    1,
    ARRAY['owner', 'support']::text[],
    ARRAY[]::text[],
    true,
    24,
    true,
    NOW(),
    NOW()
  )
ON CONFLICT ("action_key") DO UPDATE SET
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "required_approvals" = EXCLUDED."required_approvals",
  "approver_role_keys" = EXCLUDED."approver_role_keys",
  "block_self_approval" = EXCLUDED."block_self_approval",
  "expiry_hours" = EXCLUDED."expiry_hours",
  "is_active" = EXCLUDED."is_active",
  "updated_at" = NOW();

INSERT INTO "platform_approval_policies" (
  "id", "action_key", "name", "description", "required_approvals",
  "approver_role_keys", "approver_team_ids", "block_self_approval",
  "expiry_hours", "is_active", "created_at", "updated_at"
) VALUES (
  'pol_tenants_entitlements',
  'tenants.entitlements',
  'Change tenant entitlements',
  'Turns a module on or off for one restaurant. Resets when the plan changes.',
  1,
  ARRAY['owner']::text[],
  ARRAY[]::text[],
  true,
  24,
  true,
  NOW(),
  NOW()
)
ON CONFLICT ("action_key") DO UPDATE SET
  "name" = EXCLUDED."name",
  "description" = EXCLUDED."description",
  "required_approvals" = EXCLUDED."required_approvals",
  "approver_role_keys" = EXCLUDED."approver_role_keys",
  "block_self_approval" = EXCLUDED."block_self_approval",
  "expiry_hours" = EXCLUDED."expiry_hours",
  "is_active" = EXCLUDED."is_active",
  "updated_at" = NOW();
