import { useMutation, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { FormDrawer } from '@/components/ui';
import { inputClass, LabeledInput } from '@/components/common';
import { StaffPicker } from '@/components/StaffPicker';
import { ApprovalPendingError, superAdminApi, type PlatformTeamMember, type TemporaryCredentials } from '@/lib/api';
import { PLATFORM_ROLE_LABELS, useCan, type PlatformRole } from '@/lib/permissions';
import { iamApi } from '@/lib/platform-api';
import { useAuthStore } from '@/stores/auth';
import { ROLE_ORDER, ROLE_SUMMARY } from './roles';

type OnboardForm = {
  name: string;
  email: string;
  phone: string;
  role: PlatformRole;
  extraRoleId: string;
  title: string;
  departmentId: string;
  teamId: string;
  location: string;
  manager: { userId: string; label: string } | null;
};

const BLANK: OnboardForm = {
  name: '',
  email: '',
  phone: '',
  role: 'support',
  extraRoleId: '',
  title: '',
  departmentId: '',
  teamId: '',
  location: '',
  manager: null,
};

function isBuiltInRole(value: string): value is PlatformRole {
  return (ROLE_ORDER as readonly string[]).includes(value);
}

export function OnboardEmployeeDialog({
  open,
  onClose,
  onOnboarded,
  onSentForApproval,
}: {
  open: boolean;
  onClose: () => void;
  onOnboarded: (res: TemporaryCredentials & { member: PlatformTeamMember; assignWarning?: string | null }) => void;
  onSentForApproval: (ref: string) => void;
}) {
  const can = useCan();
  const isOwner = useAuthStore((s) => s.admin?.isOwner === true);
  const canSeeOrg = can(['iam.read', 'directory.read']);
  const canPickManager = can('directory.read');
  const [form, setForm] = useState<OnboardForm>(BLANK);

  const departmentsQuery = useQuery({
    queryKey: ['super-admin', 'iam', 'departments'],
    queryFn: iamApi.departments,
    enabled: open && canSeeOrg,
  });
  const teamsQuery = useQuery({
    queryKey: ['super-admin', 'iam', 'teams'],
    queryFn: iamApi.teams,
    enabled: open && canSeeOrg,
  });
  const rolesQuery = useQuery({
    queryKey: ['super-admin', 'iam', 'roles'],
    queryFn: iamApi.roles,
    enabled: open && isOwner,
  });
  const customRoles = (rolesQuery.data ?? []).filter((r) => !r.isSystem);
  const selectedCustom = customRoles.find((r) => r.id === form.extraRoleId);
  const teamOptions = (teamsQuery.data ?? []).filter((t) => !form.departmentId || t.departmentId === form.departmentId);

  const mutation = useMutation({
    mutationFn: async (f: OnboardForm) => {
      const res = await superAdminApi.inviteTeamMember({
        name: f.name.trim(),
        email: f.email.trim().toLowerCase(),
        platformRole: f.role,
        title: f.title.trim() || undefined,
        departmentId: f.departmentId || undefined,
        teamId: f.teamId || undefined,
        managerUserId: f.manager?.userId,
        location: f.location.trim() || undefined,
      });
      if (f.phone.trim()) {
        res.member = await superAdminApi.updateTeamMember(res.member.id, { phone: f.phone.trim() });
      }
      let assignWarning: string | null = null;
      if (f.extraRoleId) {
        try {
          await iamApi.assign({ userId: res.member.id, roleId: f.extraRoleId, scopeType: 'global' });
        } catch (err) {
          assignWarning =
            err instanceof ApprovalPendingError
              ? 'The account was created. The custom role is waiting for approval.'
              : `The account was created, but the custom role was not assigned. ${err instanceof Error ? err.message : 'Assign it from Role assignments.'}`;
        }
      }
      return { ...res, assignWarning };
    },
    onSuccess: (res) => {
      setForm(BLANK);
      onOnboarded(res);
    },
    onError: (err) => {
      if (err instanceof ApprovalPendingError) onSentForApproval(err.approval.ref);
    },
  });

  const set = (patch: Partial<OnboardForm>) => setForm((f) => ({ ...f, ...patch }));
  const roleHint = selectedCustom
    ? `${selectedCustom.name} is added on top of base access. Permissions are combined; a custom role does not replace the base role.`
    : `${ROLE_SUMMARY[form.role]}${isOwner ? '' : ' Add custom roles later under Role assignments.'}`;

  return (
    <FormDrawer
      open={open}
      onClose={() => {
        mutation.reset();
        onClose();
      }}
      title="Onboard employee"
      description="Creates their Cullinos platform account with a Rkyves work email. A temporary password is generated, emailed to them and shown to you once; they must change it on first sign-in."
      submitLabel="Create account"
      loading={mutation.isPending}
      error={mutation.error instanceof ApprovalPendingError ? null : mutation.error}
      submitDisabled={form.name.trim().length < 2 || !form.email.trim()}
      onSubmit={() => mutation.mutate(form)}
    >
      <div className="space-y-4">
        <LabeledInput label="Full name">
          <input required minLength={2} className={inputClass} value={form.name} onChange={(e) => set({ name: e.target.value })} />
        </LabeledInput>
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput label="Work email" hint="This is their sign-in ID.">
            <input type="email" required className={inputClass} value={form.email} onChange={(e) => set({ email: e.target.value })} />
          </LabeledInput>
          <LabeledInput label="Phone (optional)">
            <input type="tel" className={inputClass} value={form.phone} onChange={(e) => set({ phone: e.target.value })} />
          </LabeledInput>
        </div>
        <LabeledInput label="Role" hint={roleHint}>
          <select
            className={inputClass}
            value={form.extraRoleId ? `custom:${form.extraRoleId}` : form.role}
            onChange={(e) => {
              const value = e.target.value;
              if (value.startsWith('custom:')) {
                set({ extraRoleId: value.slice('custom:'.length), role: form.extraRoleId ? form.role : 'viewer' });
                return;
              }
              if (isBuiltInRole(value)) set({ role: value, extraRoleId: '' });
            }}
          >
            {isOwner && customRoles.length > 0 ? (
              <>
                <optgroup label="Built-in">
                  {ROLE_ORDER.map((role) => (
                    <option key={role} value={role}>
                      {PLATFORM_ROLE_LABELS[role]}
                    </option>
                  ))}
                </optgroup>
                <optgroup label="Custom">
                  {customRoles.map((role) => (
                    <option key={role.id} value={`custom:${role.id}`}>
                      {role.name}
                    </option>
                  ))}
                </optgroup>
              </>
            ) : (
              ROLE_ORDER.map((role) => (
                <option key={role} value={role}>
                  {PLATFORM_ROLE_LABELS[role]}
                </option>
              ))
            )}
          </select>
        </LabeledInput>
        {selectedCustom ? (
          <LabeledInput label="Base access" hint={ROLE_SUMMARY[form.role]}>
            <select
              className={inputClass}
              value={form.role}
              onChange={(e) => {
                if (isBuiltInRole(e.target.value)) set({ role: e.target.value });
              }}
            >
              {ROLE_ORDER.map((role) => (
                <option key={role} value={role}>
                  {PLATFORM_ROLE_LABELS[role]}
                </option>
              ))}
            </select>
          </LabeledInput>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <LabeledInput label="Job title (optional)">
            <input className={inputClass} value={form.title} onChange={(e) => set({ title: e.target.value })} />
          </LabeledInput>
          <LabeledInput label="Location (optional)">
            <input className={inputClass} value={form.location} onChange={(e) => set({ location: e.target.value })} />
          </LabeledInput>
        </div>
        {canSeeOrg ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <LabeledInput label="Department">
              <select className={inputClass} value={form.departmentId} onChange={(e) => set({ departmentId: e.target.value, teamId: '' })}>
                <option value="">—</option>
                {(departmentsQuery.data ?? []).map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </LabeledInput>
            <LabeledInput label="Team">
              <select
                className={inputClass}
                value={form.teamId}
                onChange={(e) => {
                  const team = teamOptions.find((t) => t.id === e.target.value);
                  set({ teamId: e.target.value, departmentId: team ? team.departmentId : form.departmentId });
                }}
              >
                <option value="">—</option>
                {teamOptions.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </LabeledInput>
          </div>
        ) : null}
        {canPickManager ? (
          <LabeledInput label="Reports to (optional)">
            <StaffPicker value={form.manager} onChange={(manager) => set({ manager })} />
          </LabeledInput>
        ) : null}
      </div>
    </FormDrawer>
  );
}
