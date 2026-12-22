import { BrowserRouter, Routes, Route } from 'react-router-dom';
import { FitnessBridge } from './bridge/FitnessBridge';
import { BodyProfileBridge } from './bridge/BodyProfileBridge';
import { RouteBridge } from './bridge/RouteBridge';
import { useWorkoutSync } from './hooks/useWorkoutSync';
import { Layout } from './components/layout/Layout';
import { useSyncStatus } from './sync/useSyncStatus';
import { BODY_PROFILE_PERSON, isOwnDataOf, SYNC_ENABLED, WORKOUT_SYNC_PERSON } from './sync/appSync';
import { Today } from './pages/Today';
import { FoodLog } from './pages/FoodLog';
import { Workouts } from './pages/Workouts';
import { Body } from './pages/Body';
import { Supplements } from './pages/Supplements';
import { Goals } from './pages/Goals';
import { Progress } from './pages/Progress';
import { Settings } from './pages/Settings';
import { Recipes } from './pages/Recipes';
import { Coach } from './pages/Coach';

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
      <Routes>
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
      </Routes>
    </BrowserRouter>
  );
}
