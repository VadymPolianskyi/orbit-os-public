import { BrowserRouter, Route } from 'react-router-dom';
import { FitnessBridge } from './bridge/FitnessBridge';
import { BodyProfileBridge } from './bridge/BodyProfileBridge';
import { RouteBridge } from './bridge/RouteBridge';
import { useWorkoutSync } from './hooks/useWorkoutSync';
import { Layout } from './components/layout/Layout';
import { useSyncStatus } from './sync/useSyncStatus';
import { BODY_PROFILE_PERSON, isOwnDataOf, SYNC_ENABLED, WORKOUT_SYNC_PERSON } from './sync/appSync';
import { lazyPage } from './shell/lazyPage';
import { AppRoutes } from './shell/AppRoutes';

const Today = lazyPage(() => import('./pages/Today'), 'Today');
const FoodLog = lazyPage(() => import('./pages/FoodLog'), 'FoodLog');
const Workouts = lazyPage(() => import('./pages/Workouts'), 'Workouts');
const Body = lazyPage(() => import('./pages/Body'), 'Body');
const Supplements = lazyPage(() => import('./pages/Supplements'), 'Supplements');
const Goals = lazyPage(() => import('./pages/Goals'), 'Goals');
const Progress = lazyPage(() => import('./pages/Progress'), 'Progress');
const Settings = lazyPage(() => import('./pages/Settings'), 'Settings');
const Recipes = lazyPage(() => import('./pages/Recipes'), 'Recipes');
const Coach = lazyPage(() => import('./pages/Coach'), 'Coach');

/** Only the person whose iPhone feeds the queue imports Apple Health workouts. */
function WorkoutSync() {
  useWorkoutSync();
  return null;
}

export default function App() {
  const status = useSyncStatus();
  // While viewing the other person's data the hub keeps showing MY summary (from the
  // last push), and nothing of theirs is sent on to Saúde.
  const viewing = SYNC_ENABLED && status.readOnly;
  return (
    <BrowserRouter>
      {isOwnDataOf(status, WORKOUT_SYNC_PERSON) && <WorkoutSync />}
      {!viewing && <FitnessBridge />}
      {isOwnDataOf(status, BODY_PROFILE_PERSON) && <BodyProfileBridge />}
      <RouteBridge />
      <AppRoutes>
        <Route element={<Layout />}>
          <Route index element={<Today />} />
          <Route path="food" element={<FoodLog />} />
          <Route path="coach" element={<Coach />} />
          <Route path="recipes" element={<Recipes />} />
          <Route path="workouts" element={<Workouts />} />
          <Route path="body" element={<Body />} />
          <Route path="supplements" element={<Supplements />} />
          <Route path="goals" element={<Goals />} />
          <Route path="progress" element={<Progress />} />
          <Route path="settings" element={<Settings />} />
        </Route>
      </AppRoutes>
    </BrowserRouter>
  );
}
