import { AppErrorBoundary } from '@cullinos/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, HashRouter } from 'react-router-dom';
import App from './App';
import { useAuthStore } from './stores/auth';
import './index.css';
import { installChunkReload } from '@cullinos/shared';

installChunkReload();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false },
  },
});

useAuthStore.subscribe((state, prev) => {
  if (state.accessToken !== prev.accessToken) queryClient.clear();
});

const Router = import.meta.env.VITE_DESKTOP === 'true' ? HashRouter : BrowserRouter;

createRoot(document.getElementById('root')!).render(
  <QueryClientProvider client={queryClient}>
    <Router>
      <AppErrorBoundary>
        <App />
      </AppErrorBoundary>
    </Router>
  </QueryClientProvider>,
);
