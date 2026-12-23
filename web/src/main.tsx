import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import { registerSW } from 'virtual:pwa-register';
import { startAppUpdates } from './app/app-update';
import { router } from './app/router';
import { AuthGate } from './features/auth/auth-gate';
import { CoverNotice } from './features/covers/cover-notice';
import { PendingProgressSync } from './features/reader/pending-progress-sync';
import { TomeOpening } from './features/reader/tome-opening';
import { queryClient } from './lib/query-client';
// Paints the chosen accent before the first render.
import './lib/accent';
import './index.css';

startAppUpdates(registerSW);

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Root element #root not found');
}

createRoot(rootElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <AuthGate>
        <RouterProvider router={router} />
        <PendingProgressSync />
        <TomeOpening onNavigate={(path) => void router.navigate(path)} />
        <CoverNotice />
      </AuthGate>
    </QueryClientProvider>
  </StrictMode>,
);
