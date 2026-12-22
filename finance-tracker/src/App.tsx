import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ParentBridge } from './components/shared/ParentBridge';
import { InvestmentSavingsListener } from './components/shared/InvestmentSavingsListener';
import { UsdSalarySync } from './components/shared/UsdSalarySync';
import { RouteBridge } from './components/shared/RouteBridge';
import { Layout } from './components/layout/Layout';
import { AutoBackup } from './components/backup/AutoBackup';
import { Dashboard } from './pages/Dashboard';
import { Transactions } from './pages/Transactions';
import { Budget } from './pages/Budget';
import { Categories } from './pages/Categories';
import { Payments } from './pages/Payments';
import { Debts } from './pages/Debts';
import { Garage } from './pages/Garage';
import { Savings } from './pages/Savings';
import { Insights } from './pages/Insights';
import { CategoryInsights } from './pages/CategoryInsights';
import { Taxes } from './pages/Taxes';
import { Shopping } from './pages/Shopping';
import { Wallet } from './pages/Wallet';
import { Advisor } from './pages/Advisor';

export default function App() {
  return (
    <BrowserRouter>
      <ParentBridge />
      <InvestmentSavingsListener />
      <RouteBridge />
      <UsdSalarySync />
      <AutoBackup />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="spending" element={<Transactions />} />
          <Route path="extrato" element={<Navigate to="/spending?view=all" replace />} />
          <Route path="shopping" element={<Shopping />} />
          <Route path="budget" element={<Budget />} />
          <Route path="categories" element={<Categories />} />
          <Route path="payments" element={<Payments />} />
          <Route path="debts" element={<Debts />} />
          <Route path="garage" element={<Garage />} />
          <Route path="savings" element={<Savings />} />
          <Route path="wallet" element={<Wallet />} />
          <Route path="advisor" element={<Advisor />} />
          <Route path="taxes" element={<Taxes />} />
          <Route path="insights" element={<Insights />} />
          <Route path="insights/category/:categoryId" element={<CategoryInsights />} />
          {/* The three pages Pagamentos replaced. The hub persists the last path
              per app (`orbit:route`), so a saved `/installments` would otherwise
              land on a blank screen after a refresh. */}
          <Route path="templates" element={<Navigate to="/payments?tab=recurring" replace />} />
          <Route path="installments" element={<Navigate to="/payments?tab=installments" replace />} />
          <Route path="credit-cards" element={<Navigate to="/payments" replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
