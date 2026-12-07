const LABELS: Record<string, string> = {
  'tenant.provisioned': 'Restaurant onboarded',
  'tenant.environment_changed': 'Sandbox / live setting changed',
  'staff.created': 'Staff account created',
  'auth.login_success': 'Signed in',
  'auth.login_failed': 'Sign-in failed',
  'auth.password_changed': 'Password changed',
  'platform.login_success': 'Platform sign-in',
  'platform.login_failed': 'Platform sign-in failed',
  'platform.login_password_ok': 'Platform password accepted (OTP sent)',
  activate: 'Reactivated',
  suspend: 'Suspended',
  delete: 'Deleted',
};

/** Readable audit action; unknown keys become "Order status changed" style text. */
export function auditActionLabel(action: string): string {
  if (LABELS[action]) return LABELS[action];
  const words = action.replace(/[._]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}
