import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { resolveViteApiBase } from '@cullinos/shared';
import { decodeJwtPayload, useAuthStore } from '@/stores/auth';

const API_BASE = resolveViteApiBase({
  viteApiUrl: import.meta.env.VITE_API_URL,
  isProd: import.meta.env.PROD,
});

/**
 * Consumes ?impersonationCode= (opaque handoff) — JWT is never placed in the URL.
 * Legacy ?impersonationToken= is stripped and rejected.
 */
export function ImpersonationHandoff() {
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const setAuth = useAuthStore((s) => s.setAuth);
  const [error, setError] = useState<string | null>(null);
  const exchangeStarted = useRef(false);

  useEffect(() => {
    const code = params.get('impersonationCode');
    const legacyToken = params.get('impersonationToken');

    // The route guard may redirect to /login (changing params) before the exchange returns.
    // The code is single-use, so run the exchange once and never drop its result.
    if (code && !exchangeStarted.current) {
      exchangeStarted.current = true;
      (async () => {
        try {
          const res = await fetch(`${API_BASE}/public/impersonation/exchange`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code }),
          });
          const body = (await res.json().catch(() => ({}))) as {
            accessToken?: string;
            message?: string;
          };
          if (!res.ok || !body.accessToken) {
            throw new Error(body.message || 'Invalid or expired support handoff');
          }
          applyToken(body.accessToken);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Support handoff failed');
          const next = new URLSearchParams(params);
          next.delete('impersonationCode');
          setParams(next, { replace: true });
        }
      })();
      return;
    }

    if (legacyToken) {
      setError('This support link format is no longer supported. Start a new support session.');
      const next = new URLSearchParams(params);
      next.delete('impersonationToken');
      setParams(next, { replace: true });
    }

    function applyToken(token: string) {
      const payload = decodeJwtPayload(token);
      if (!payload?.sub || !payload.organizationId || !payload.impersonation) {
        setError('Invalid or expired support session token.');
        return;
      }

      const permissions = Array.isArray(payload.permissions)
        ? (payload.permissions as string[])
        : [];

      setAuth({
        accessToken: token,
        refreshToken: '',
        permissions,
        impersonation: true,
        impersonatedBy:
          typeof payload.impersonatedBy === 'string' ? payload.impersonatedBy : null,
        user: {
          id: String(payload.sub),
          organizationId: String(payload.organizationId),
          email: String(payload.email ?? ''),
          firstName: 'Support',
          lastName: 'Session',
          phone: null,
          avatarUrl: null,
          isActive: true,
          lastLoginAt: null,
          createdAt: new Date().toISOString(),
          mustChangePassword: false,
        },
      });

      const next = new URLSearchParams(params);
      next.delete('impersonationCode');
      next.delete('impersonationToken');
      setParams(next, { replace: true });
      navigate('/', { replace: true });
    }
  }, [params, setParams, setAuth, navigate]);

  if (!error) return null;

  return (
    <div className="fixed inset-x-0 top-0 z-[100] bg-status-error px-4 py-2 text-center text-sm text-white">
      {error}
    </div>
  );
}
