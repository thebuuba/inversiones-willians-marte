import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthProvider } from '@/lib/auth-context';
import { AppShell } from '@/components/layout/app-shell';
import { ServiceWorkerRegister } from '@/components/pwa/service-worker-register';
import { DesktopRouter } from './router';
import '../src/app/globals.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider>
      <AppShell>
        <DesktopRouter />
      </AppShell>
    </AuthProvider>
    <ServiceWorkerRegister />
  </StrictMode>,
);
