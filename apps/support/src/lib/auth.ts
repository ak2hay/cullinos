import { useSession, type SessionUser } from '@/stores/session';
import { apiRequest } from './api';

export type LoginChallenge = { requiresOtp: true; challengeToken: string };

type AgentLoginSuccess = {
  accessToken: string;
  admin: { id: string; email: string; name: string; platformRole?: string; platformPermissions?: string[] };
};

function toSession(raw: AgentLoginSuccess): { accessToken: string; user: SessionUser } {
  return {
    accessToken: raw.accessToken,
    user: {
      id: raw.admin.id,
      name: raw.admin.name,
      email: raw.admin.email,
      platformRole: raw.admin.platformRole,
      platformPermissions: raw.admin.platformPermissions ?? [],
    },
  };
}

function finish(raw: AgentLoginSuccess) {
  const s = toSession(raw);
  useSession.getState().setSession({ mode: 'agent', ...s });
}

export async function login(payload: { email: string; password: string; captchaToken?: string }): Promise<LoginChallenge | null> {
  const raw = await apiRequest<LoginChallenge | AgentLoginSuccess>(
    '/super-admin/login',
    { method: 'POST', body: JSON.stringify(payload) },
    false,
  );
  if ('requiresOtp' in raw && raw.requiresOtp) return raw;
  finish(raw as AgentLoginSuccess);
  return null;
}

export async function verifyOtp(payload: { challengeToken: string; otp: string }) {
  const raw = await apiRequest<AgentLoginSuccess>('/super-admin/verify-otp', { method: 'POST', body: JSON.stringify(payload) }, false);
  finish(raw);
}

export function resendOtp(challengeToken: string) {
  return apiRequest<LoginChallenge>('/super-admin/resend-otp', { method: 'POST', body: JSON.stringify({ challengeToken }) }, false);
}
