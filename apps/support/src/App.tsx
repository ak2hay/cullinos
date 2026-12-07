import type { ReactNode } from 'react';
import { useEffect } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AgentShell } from '@/components/AgentShell';
import { LoginPage } from '@/pages/LoginPage';
import { AgentApprovalsPage } from '@/pages/agent/AgentApprovalsPage';
import { AgentDashboardPage } from '@/pages/agent/AgentDashboardPage';
import { AgentGrantsPage } from '@/pages/agent/AgentGrantsPage';
import { AgentKnowledgePage } from '@/pages/agent/AgentKnowledgePage';
import { AgentShiftsPage } from '@/pages/agent/AgentShiftsPage';
import { AgentNewTicketPage } from '@/pages/agent/AgentNewTicketPage';
import { AgentQueuePage } from '@/pages/agent/AgentQueuePage';
import { AgentTicketPage } from '@/pages/agent/AgentTicketPage';
import { useSession } from '@/stores/session';

function RequireAgent({ children }: { children: ReactNode }) {
  const session = useSession();
  const location = useLocation();
  if (!session.accessToken || session.mode !== 'agent') {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  return <>{children}</>;
}

function HomeRedirect() {
  const session = useSession();
  if (session.accessToken && session.mode === 'agent') return <Navigate to="/agent" replace />;
  return <Navigate to="/login" replace />;
}

/** Clears restaurant sessions saved when this host still had a customer login. */
function DropRestaurantSession() {
  const mode = useSession((s) => s.mode);
  const logout = useSession((s) => s.logout);
  useEffect(() => {
    if (mode && (mode as string) !== 'agent') logout();
  }, [mode, logout]);
  return null;
}

export default function App() {
  return (
    <>
      <DropRestaurantSession />
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/agent"
          element={
            <RequireAgent>
              <AgentShell />
            </RequireAgent>
          }
        >
          <Route index element={<Navigate to="grants" replace />} />
          <Route path="approvals" element={<AgentApprovalsPage />} />
          <Route path="queue/:queue" element={<AgentQueuePage />} />
          <Route path="tickets/new" element={<AgentNewTicketPage />} />
          <Route path="tickets/:id" element={<AgentTicketPage />} />
          <Route path="knowledge" element={<AgentKnowledgePage />} />
          <Route path="dashboard" element={<AgentDashboardPage />} />
          <Route path="grants" element={<AgentGrantsPage />} />
          <Route path="shifts" element={<AgentShiftsPage />} />
        </Route>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="*" element={<HomeRedirect />} />
      </Routes>
    </>
  );
}
