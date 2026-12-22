import { useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { Layout } from './components/layout/Layout';
import { RouteBridge } from './bridge/RouteBridge';
import { SaudeBridge } from './bridge/SaudeBridge';
import { BodyProfileListener } from './bridge/BodyProfileListener';
import { useCabinet, connectLive } from './store/cabinetStore';
import { useExpiryNotifications } from './hooks/useExpiryNotifications';
import { useLang } from './i18n/lang';
import { Feel } from './pages/Feel';
import { SymptomPage } from './pages/Symptom';
import { MedicineDetail } from './pages/MedicineDetail';
import { Review } from './pages/Review';
import { Cabinet } from './pages/Cabinet';
import { Add } from './pages/Add';
import { Expiry } from './pages/Expiry';
import { Records } from './pages/Records';
import { DocumentView } from './pages/DocumentView';
import { Settings } from './pages/Settings';
import { Ask } from './pages/Ask';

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
      <Routes>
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
      </Routes>
    </BrowserRouter>
  );
}

/** Re-mounts the whole app when the language changes, so every t() re-runs (main.tsx renders this). */
export function LangRoot() {
  const lang = useLang();
  return <App key={lang} />;
}
