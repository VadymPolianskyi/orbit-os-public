import { BrowserRouter, Route } from 'react-router-dom';
import { ParentBridge } from './components/shared/ParentBridge';
import { SavingsBridge } from './components/shared/SavingsBridge';
import { HistoryRebuilder } from './components/shared/HistoryRebuilder';
import { RouteBridge } from './components/shared/RouteBridge';
import { AutoBackup } from './components/shared/AutoBackup';
import { LinkedLegRepair } from './components/shared/LinkedLegRepair';
import { SalaryReceiptListener } from './components/income/SalaryReceiptListener';
import { Layout } from './components/layout/Layout';
import { LivePricer } from './components/shared/LivePricer';
import { lazyPage } from './shell/lazyPage';
import { AppRoutes } from './shell/AppRoutes';

const Dashboard = lazyPage(() => import('./pages/Dashboard'), 'Dashboard');
const TransactionLog = lazyPage(() => import('./pages/TransactionLog'), 'TransactionLog');
const AssetClassPage = lazyPage(() => import('./pages/AssetClassPage'), 'AssetClassPage');
const AssetDetailPage = lazyPage(() => import('./pages/AssetDetailPage'), 'AssetDetailPage');
const WalletsAssets = lazyPage(() => import('./pages/WalletsAssets'), 'WalletsAssets');
const IncomePage = lazyPage(() => import('./pages/IncomePage'), 'IncomePage');
const DividendsPage = lazyPage(() => import('./pages/DividendsPage'), 'DividendsPage');
const PlanPage = lazyPage(() => import('./pages/PlanPage'), 'PlanPage');
const AdvisorPage = lazyPage(() => import('./pages/AdvisorPage'), 'AdvisorPage');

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
      <AppRoutes parked={<LivePricer />}>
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
      </AppRoutes>
    </BrowserRouter>
  );
}
