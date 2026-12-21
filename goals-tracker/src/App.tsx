import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { GoalsBridge } from './bridge/GoalsBridge';
import { RouteBridge } from './bridge/RouteBridge';
import { Layout } from './components/layout/Layout';
import { Roadmap } from './pages/Roadmap';
import { Habits } from './pages/Habits';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';

export default function App() {
  return (
    <BrowserRouter>
      <GoalsBridge />
      <RouteBridge />
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Roadmap />} />
          <Route path="habits" element={<Habits />} />
          <Route path="progress" element={<Progress />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
