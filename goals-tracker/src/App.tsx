import { BrowserRouter, Route } from 'react-router-dom';
import { FinanceBridge } from './bridge/FinanceBridge';
import { GoalsBridge } from './bridge/GoalsBridge';
import { RouteBridge } from './bridge/RouteBridge';
import { Layout } from './components/layout/Layout';
import { lazyPage } from './shell/lazyPage';
import { AppRoutes } from './shell/AppRoutes';

const Roadmap = lazyPage(() => import('./pages/Roadmap'), 'Roadmap');
const Habits = lazyPage(() => import('./pages/Habits'), 'Habits');
const Hobbies = lazyPage(() => import('./pages/Hobbies'), 'Hobbies');
const Progress = lazyPage(() => import('./pages/Progress'), 'Progress');
const Settings = lazyPage(() => import('./pages/Settings'), 'Settings');

export default function App() {
  return (
    <BrowserRouter>
      <GoalsBridge />
      <FinanceBridge />
      <RouteBridge />
      <AppRoutes>
        <Route element={<Layout />}>
          <Route index element={<Roadmap />} />
          <Route path="habits" element={<Habits />} />
          <Route path="hobbies" element={<Hobbies />} />
          <Route path="progress" element={<Progress />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </AppRoutes>
    </BrowserRouter>
  );
}
