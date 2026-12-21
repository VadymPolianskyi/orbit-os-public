import { useState } from 'react';
import { TimeLogModal, type TimeLogTarget } from './TimeLogModal';

/** The "Log time" popup, for any view with a sub-goal or task to log against. Render `dialog`; call `openLog`. */
export function useTimeLog() {
  const [target, setTarget] = useState<TimeLogTarget | null>(null);
  return {
    dialog: target ? <TimeLogModal target={target} onClose={() => setTarget(null)} /> : null,
    openLog: (t: TimeLogTarget) => setTarget(t),
  };
}
