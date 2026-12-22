import { useEffect } from 'react';
import { BrowserRouter, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { RouteBridge } from './bridge/RouteBridge';
import { SaudeBridge } from './bridge/SaudeBridge';
import { BodyProfileListener } from './bridge/BodyProfileListener';
import { useCabinet, connectLive } from './store/cabinetStore';
import { useExpiryNotifications } from './hooks/useExpiryNotifications';
import { useLang } from './i18n/lang';
import { lazyPage } from './shell/lazyPage';
import { AppRoutes } from './shell/AppRoutes';

const Feel = lazyPage(() => import('./pages/Feel'), 'Feel');
const SymptomPage = lazyPage(() => import('./pages/Symptom'), 'SymptomPage');
const MedicineDetail = lazyPage(() => import('./pages/MedicineDetail'), 'MedicineDetail');
const Review = lazyPage(() => import('./pages/Review'), 'Review');
const Cabinet = lazyPage(() => import('./pages/Cabinet'), 'Cabinet');
const Add = lazyPage(() => import('./pages/Add'), 'Add');
const Expiry = lazyPage(() => import('./pages/Expiry'), 'Expiry');
const Records = lazyPage(() => import('./pages/Records'), 'Records');
const DocumentView = lazyPage(() => import('./pages/DocumentView'), 'DocumentView');
const Settings = lazyPage(() => import('./pages/Settings'), 'Settings');
const Ask = lazyPage(() => import('./pages/Ask'), 'Ask');

function Boot() {
  useEffect(() => {
    void useCabinet.getState().load();
    return connectLive();
  }, []);
  useExpiryNotifications();
  return null;
}

export default function App() {
  return (
    <BrowserRouter>
      <Boot />
      <SaudeBridge />
      <RouteBridge />
      <BodyProfileListener />
      <AppRoutes>
        <Route element={<Layout />}>
          <Route index element={<Feel />} />
          <Route path="sintoma/:id" element={<SymptomPage />} />
          <Route path="remedio/:id" element={<MedicineDetail />} />
          <Route path="remedio/:id/revisar" element={<Review />} />
          <Route path="armario" element={<Cabinet />} />
          <Route path="adicionar" element={<Add />} />
          <Route path="validade" element={<Expiry />} />
          <Route path="perguntar" element={<Ask />} />
          <Route path="exames" element={<Records />} />
          <Route path="exames/:id" element={<DocumentView />} />
          <Route path="ajustes" element={<Settings />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </AppRoutes>
    </BrowserRouter>
  );
}

/** Re-mounts the whole app when the language changes, so every t() re-runs (main.tsx renders this). */
export function LangRoot() {
  const lang = useLang();
  return <App key={lang} />;
}
