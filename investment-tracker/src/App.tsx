import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { ParentBridge } from './components/shared/ParentBridge';
import { SavingsBridge } from './components/shared/SavingsBridge';
import { HistoryRebuilder } from './components/shared/HistoryRebuilder';
import { RouteBridge } from './components/shared/RouteBridge';
import { AutoBackup } from './components/shared/AutoBackup';
import { LinkedLegRepair } from './components/shared/LinkedLegRepair';
import { SalaryReceiptListener } from './components/income/SalaryReceiptListener';
import { Layout } from './components/layout/Layout';
import { Dashboard } from './pages/Dashboard';
import { TransactionLog } from './pages/TransactionLog';
import { AssetClassPage } from './pages/AssetClassPage';
import { AssetDetailPage } from './pages/AssetDetailPage';
import { WalletsAssets } from './pages/WalletsAssets';
import { IncomePage } from './pages/IncomePage';
import { DividendsPage } from './pages/DividendsPage';
import { PlanPage } from './pages/PlanPage';
import { AdvisorPage } from './pages/AdvisorPage';

export default function App() {
  return (
    <BrowserRouter>
      <ParentBridge />
      <SavingsBridge />
      <HistoryRebuilder />
      <RouteBridge />
      <AutoBackup />
      <LinkedLegRepair />
      <SalaryReceiptListener />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="log" element={<TransactionLog />} />
          <Route path="crypto" element={<AssetClassPage key="Crypto" assetClass="Crypto" />} />
          <Route path="stocks" element={<AssetClassPage key="Stock" assetClass="Stock" />} />
          <Route path="cash" element={<AssetClassPage key="Cash" assetClass="Cash" />} />
          <Route path="metals" element={<AssetClassPage key="Metals" assetClass="Metals" />} />
          <Route path="land" element={<AssetClassPage key="Land" assetClass="Land" />} />
          <Route path="ua" element={<AssetClassPage key="UA" assetClass="UA" />} />
          <Route path="debt" element={<AssetClassPage key="Debt" assetClass="Debt" />} />
          <Route path="asset/:assetId" element={<AssetDetailPage />} />
          <Route path="dividends" element={<DividendsPage />} />
          <Route path="income" element={<IncomePage />} />
          <Route path="advisor" element={<AdvisorPage />} />
          <Route path="plan" element={<PlanPage />} />
          <Route path="settings" element={<WalletsAssets />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
