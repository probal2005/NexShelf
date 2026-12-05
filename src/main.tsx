import { lazy, Suspense } from 'react';
import { LocaleProvider } from './utils/locale';
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

const InstallPage = lazy(() => import('./components/InstallPage'));
const isInstallPage = new URLSearchParams(window.location.search).get('install') === '1';
createRoot(document.getElementById('root')!).render(
  <LocaleProvider>
    {isInstallPage ? <Suspense fallback={null}><InstallPage /></Suspense> : <App />}
  </LocaleProvider>,
);
