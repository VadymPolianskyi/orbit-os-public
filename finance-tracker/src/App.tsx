import { BrowserRouter, Route, Navigate } from 'react-router-dom';
import { ParentBridge } from './components/shared/ParentBridge';
import { InvestmentSavingsListener } from './components/shared/InvestmentSavingsListener';
import { HobbyBillsBridge } from './components/shared/HobbyBillsBridge';
import { UsdSalarySync } from './components/shared/UsdSalarySync';
import { RouteBridge } from './components/shared/RouteBridge';
import { Layout } from './components/layout/Layout';
import { AutoBackup } from './components/backup/AutoBackup';
import { lazyPage } from './shell/lazyPage';
import { AppRoutes } from './shell/AppRoutes';

const Dashboard = lazyPage(() => import('./pages/Dashboard'), 'Dashboard');
const Transactions = lazyPage(() => import('./pages/Transactions'), 'Transactions');
const Budget = lazyPage(() => import('./pages/Budget'), 'Budget');
const CategoryPlan = lazyPage(() => import('./pages/CategoryPlan'), 'CategoryPlan');
const Categories = lazyPage(() => import('./pages/Categories'), 'Categories');
const Payments = lazyPage(() => import('./pages/Payments'), 'Payments');
const Debts = lazyPage(() => import('./pages/Debts'), 'Debts');
const Garage = lazyPage(() => import('./pages/Garage'), 'Garage');
const Savings = lazyPage(() => import('./pages/Savings'), 'Savings');
const Insights = lazyPage(() => import('./pages/Insights'), 'Insights');
const CategoryInsights = lazyPage(() => import('./pages/CategoryInsights'), 'CategoryInsights');
const Taxes = lazyPage(() => import('./pages/Taxes'), 'Taxes');
const Shopping = lazyPage(() => import('./pages/Shopping'), 'Shopping');
const Wallet = lazyPage(() => import('./pages/Wallet'), 'Wallet');
const Projects = lazyPage(() => import('./pages/Projects'), 'Projects');
const ProjectDetail = lazyPage(() => import('./pages/ProjectDetail'), 'ProjectDetail');
const ProjectStagePage = lazyPage(() => import('./pages/ProjectStagePage'), 'ProjectStagePage');
const Advisor = lazyPage(() => import('./pages/Advisor'), 'Advisor');

export default function App() {
  return (
    <BrowserRouter>
      <ParentBridge />
      <InvestmentSavingsListener />
      <RouteBridge />
      <HobbyBillsBridge />
      <UsdSalarySync />
      <AutoBackup />
      <AppRoutes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="spending" element={<Transactions />} />
          <Route path="extrato" element={<Navigate to="/spending?view=all" replace />} />
          <Route path="shopping" element={<Shopping />} />
          <Route path="budget" element={<Budget />} />
          <Route path="plan" element={<CategoryPlan />} />
          <Route path="projects" element={<Projects />} />
          <Route path="projects/:projectId" element={<ProjectDetail />} />
          <Route path="projects/:projectId/stage/:stageId" element={<ProjectStagePage />} />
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
      </AppRoutes>
    </BrowserRouter>
  );
}
