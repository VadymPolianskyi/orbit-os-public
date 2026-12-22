import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { BrowserRouter, Routes, Route, useLocation, useNavigate } from 'react-router-dom';
import { LayoutGrid, Milestone, PiggyBank, TrendingUp, CalendarDays, Dumbbell, HeartPulse, RefreshCw, Moon, Sun, Orbit as OrbitIcon } from 'lucide-react';
import type { AppId } from './types';
import { GOALS_URL, FINANCE_URL, INVESTMENT_URL, EVENTS_APP_URL, FITNESS_URL, SAUDE_URL, APP_URLS } from './config';
import { useGoalsBridge } from './hooks/useGoalsBridge';
import { useEventsData } from './hooks/useEventsData';
import { useFinanceBridge } from './hooks/useFinanceBridge';
import { useInvestmentBridge } from './hooks/useInvestmentBridge';
import { useFitnessBridge } from './hooks/useFitnessBridge';
import { useSaudeBridge } from './hooks/useSaudeBridge';
import { useTheme } from './hooks/useTheme';
import { useKeyboardFrame } from './hooks/useKeyboardFrame';
import { AppFrame } from './components/AppFrame';
import { Home } from './components/Home';
import { useSignedInPerson } from './hooks/useSignedInPerson';
import { getLastPath, listenForRouteChanges } from './utils/routes';
import { onRouteReport, type PendingOpen } from './utils/pendingOpen';
import { routeMessage, type RelayCache } from './utils/relay';
import { targetOriginFor } from './utils/origin';
import { AccountMenu } from './components/AccountMenu';
import { useLangBroadcast } from './hooks/useLangBroadcast';
import { useLang } from './i18n/lang';
import { t } from './i18n';
import { navLabel, type View } from './utils/nav';
import { useFrameQueue } from './hooks/useFrameQueue';
import type { FrameApp } from './utils/frameQueue';

const NAV: { id: View; to: string; icon: typeof LayoutGrid }[] = [
  { id: 'dashboard', to: '/', icon: LayoutGrid },
  { id: 'goals', to: '/goals', icon: Milestone },
  { id: 'finance', to: '/finance', icon: PiggyBank },
  { id: 'investment', to: '/investment', icon: TrendingUp },
  { id: 'events', to: '/events', icon: CalendarDays },
  { id: 'fitness', to: '/fitness', icon: Dumbbell },
  { id: 'saude', to: '/saude', icon: HeartPulse },
];

// Nav badge color per app — each app's own accent (matches its Dashboard tile).
// Literal class strings so Tailwind's JIT picks them up.
const ATTENTION_BADGE: Record<AppId, string> = {
  goals: 'bg-violet-500 text-white dark:bg-violet-400 dark:text-violet-950',
  finance: 'bg-blue-500 text-white dark:bg-blue-400 dark:text-blue-950',
  investment: 'bg-emerald-500 text-white dark:bg-emerald-400 dark:text-emerald-950',
  events: 'bg-fuchsia-500 text-white dark:bg-fuchsia-400 dark:text-fuchsia-950',
  fitness: 'bg-orange-500 text-white dark:bg-orange-400 dark:text-orange-950',
  saude: 'bg-teal-500 text-white dark:bg-teal-400 dark:text-teal-950',
};

const FRAME_VISIBLE = { position: 'fixed', top: '4rem', left: 0, right: 0, bottom: 0 } as const;
// Not opened yet: 1×1 px tells the app to run its bridges only, with no page (each app's src/shell/parked.ts).
const FRAME_PARKED = { position: 'absolute', top: 0, left: '-9999px', width: 1, height: 1, opacity: 0 } as const;
// Opened before: keeps its size, so coming back is instant (no new layout, charts or scroll position).
const FRAME_HIDDEN = { ...FRAME_VISIBLE, transform: 'translateX(-200vw)', visibility: 'hidden' } as const;

const FRAMES: { app: FrameApp; src: string }[] = [
  { app: 'finance', src: FINANCE_URL },
  { app: 'investment', src: INVESTMENT_URL },
  { app: 'fitness', src: FITNESS_URL },
  { app: 'goals', src: GOALS_URL },
  { app: 'saude', src: SAUDE_URL },
];

function viewFromPath(pathname: string): View {
  const seg = pathname.slice(1).split('/')[0];
  return seg === 'goals' || seg === 'finance' || seg === 'investment' || seg === 'events' || seg === 'fitness' || seg === 'saude'
    ? seg
    : 'dashboard';
}

function Shell() {
  const location = useLocation();
  const navigate = useNavigate();
  const view = viewFromPath(location.pathname);

  const [refreshKey, setRefreshKey] = useState(0);
  const { theme, toggle } = useTheme();
  // Re-render the hub's own text in the new language and pass it on to every app. The
  // iframes are never re-mounted for it: each app switches by itself.
  useLang();
  useLangBroadcast();
  // While a tablet/phone keyboard is open, the visible app frame shrinks to the area above it.
  const keyboardFrame = useKeyboardFrame();
  const visibleFrame = keyboardFrame ?? FRAME_VISIBLE;

  const financeRef = useRef<HTMLIFrameElement>(null);
  const investmentRef = useRef<HTMLIFrameElement>(null);
  const fitnessRef = useRef<HTMLIFrameElement>(null);
  const saudeRef = useRef<HTMLIFrameElement>(null);
  const goalsRef = useRef<HTMLIFrameElement>(null);
  const frameRefs: Record<FrameApp, RefObject<HTMLIFrameElement | null>> = {
    finance: financeRef,
    investment: investmentRef,
    fitness: fitnessRef,
    goals: goalsRef,
    saude: saudeRef,
  };
  const frames = useFrameQueue(view);
  const relayCache = useRef<RelayCache>({ incomeHistory: null, savingsContributions: null, bodyProfile: null });
  // Per-app "needs you" counts pushed via orbit:attention — drives the nav badges.
  const [attention, setAttention] = useState<Partial<Record<AppId, number>>>({});

  // Relay messages between embedded apps (decision logic lives in
  // utils/relay.ts — this effect only executes the actions it returns)
  useEffect(() => {
    // Only these four are ever relayed into today (fitness/saude for the
    // body-profile pair); add a ref here if a relay action targets another app.
    const frames: Partial<Record<AppId, RefObject<HTMLIFrameElement | null>>> = {
      finance: financeRef,
      investment: investmentRef,
      fitness: fitnessRef,
      saude: saudeRef,
    };
    function onMessage(e: MessageEvent) {
      for (const action of routeMessage(e.data, e.origin, relayCache.current)) {
        switch (action.kind) {
          case 'forward':
            frames[action.to]?.current?.contentWindow?.postMessage(action.message, targetOriginFor(APP_URLS[action.to]));
            break;
          case 'navigate':
            navigate(action.path);
            break;
          case 'cache-income':
            relayCache.current.incomeHistory = action.message;
            break;
          case 'cache-savings':
            relayCache.current.savingsContributions = action.message;
            break;
          case 'cache-body-profile':
            relayCache.current.bodyProfile = action.message;
            break;
          case 'attention':
            setAttention((prev) => (prev[action.app] === action.pending ? prev : { ...prev, [action.app]: action.pending }));
            break;
        }
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [navigate]);

  const goals = useGoalsBridge(); // always listening — pushed live via postMessage, no refresh needed
  const events = useEventsData(refreshKey);
  const finance = useFinanceBridge(); // always listening — pushed live via postMessage, no refresh needed
  const investment = useInvestmentBridge(); // same push-based pattern, no refresh needed
  const fitness = useFitnessBridge(); // same push-based pattern, no refresh needed
  const saude = useSaudeBridge(); // same push-based pattern — Saúde's own server is only polled by Saúde itself

  // Home quick actions: show the app, then ask it to open the page (its add form, say).
  // The five always-mounted apps take the path live (orbit:open); Event Scout mounts on demand, so it just opens.
  const pendingOpen = useRef<PendingOpen | null>(null);
  const postOpen = useCallback((app: AppId, path: string) => {
    const frame: Partial<Record<AppId, RefObject<HTMLIFrameElement | null>>> = {
      finance: financeRef,
      investment: investmentRef,
      fitness: fitnessRef,
      goals: goalsRef,
      saude: saudeRef,
    };
    frame[app]?.current?.contentWindow?.postMessage({ source: 'orbit-hub', type: 'orbit:open', path }, targetOriginFor(APP_URLS[app]));
  }, []);
  function openPath(app: AppId, path: string) {
    navigate(`/${app}`);
    pendingOpen.current = { app, path, at: Date.now(), resent: 0 };
    postOpen(app, path);
  }

  // Remembers each embedded app's own last sub-path (e.g. finance-tracker's
  // /budget) so a hub refresh reopens it there instead of at its root. A
  // report also tells a quick action whether its open arrived (see pendingOpen.ts).
  useEffect(
    () =>
      listenForRouteChanges((app, path) => {
        const p = pendingOpen.current;
        const next = onRouteReport(p, app, path, Date.now());
        if (next === 'done') pendingOpen.current = null;
        if (next === 'resend' && p) {
          p.resent += 1;
          postOpen(p.app, p.path);
        }
      }),
    [postOpen]
  );

  const person = useSignedInPerson();

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/60 via-slate-50 to-slate-50 dark:from-slate-950 dark:via-slate-950 dark:to-slate-950 transition-colors">
      <header className="sticky top-0 z-10 bg-white/80 dark:bg-slate-900/80 backdrop-blur border-b border-slate-100 dark:border-slate-800 transition-colors">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 flex-shrink-0">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-fuchsia-500 flex items-center justify-center text-white shadow-sm shadow-indigo-500/30">
              <OrbitIcon size={17} strokeWidth={2.25} />
            </div>
            <span className="hidden sm:inline font-bold text-slate-800 dark:text-slate-100 tracking-tight">Orbit</span>
          </div>

          {/* Icons only until there is room for every label (xl); the open app keeps its label from
              sm. On a narrow phone the bar scrolls sideways instead of pushing the buttons off. */}
          <nav className="flex items-center gap-1 bg-slate-100/70 dark:bg-slate-800/60 rounded-xl p-1 min-w-0 overflow-x-auto [scrollbar-width:none]">
            {NAV.map(({ id, to, icon: Icon }) => {
              const label = navLabel(id);
              const pending = id === 'dashboard' ? 0 : attention[id] ?? 0;
              return (
                <button
                  key={id}
                  onClick={() => navigate(to)}
                  title={label}
                  aria-label={label}
                  className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 sm:px-3 py-2 xl:py-1.5 rounded-lg text-sm font-medium transition-colors ${
                    view === id
                      ? 'bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon size={16} className="xl:w-3.5 xl:h-3.5" />
                  <span className={view === id ? 'hidden sm:inline' : 'hidden xl:inline'}>{label}</span>
                  {pending > 0 && id !== 'dashboard' && (
                    <span
                      title={t('nav.pending', { count: pending })}
                      aria-label={t('nav.pending', { count: pending })}
                      className={`ml-0.5 min-w-[1.125rem] h-[1.125rem] px-1 inline-flex items-center justify-center rounded-full text-[10px] font-semibold leading-none ${ATTENTION_BADGE[id]}`}
                    >
                      {pending > 99 ? '99+' : pending}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1 flex-shrink-0">
            <button
              onClick={toggle}
              title={theme === 'dark' ? t('shell.themeLight') : t('shell.themeDark')}
              className="p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button
              onClick={() => setRefreshKey((k) => k + 1)}
              title={t('shell.refresh')}
              className="hidden sm:inline-flex p-2 text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors"
            >
              <RefreshCw size={16} />
            </button>
            <AccountMenu />
          </div>
        </div>
      </header>

      <main className="relative">
        {view === 'dashboard' && (
          <Home
            person={person}
            goals={goals}
            finance={finance}
            investment={investment}
            events={events}
            fitness={fitness}
            saude={saude}
            onOpenApp={(app) => navigate(`/${app}`)}
            onOpenPath={openPath}
          />
        )}

        {view === 'events' && (
          <div style={visibleFrame}>
            <AppFrame src={EVENTS_APP_URL} title={t('nav.eventScout')} theme={theme} initialPath={getLastPath('events')} />
          </div>
        )}

        {/* These five stay mounted on every view (just moved off-screen when not active) so
            their postMessage bridges keep the dashboard's numbers live without needing the
            user to open those tabs first. They start a few at a time: see utils/frameQueue.ts. */}
        {FRAMES.map(({ app, src }) => {
          if (!frames.started.has(app)) return null;
          return (
            <div key={app} style={view === app ? visibleFrame : frames.opened.has(app) ? FRAME_HIDDEN : FRAME_PARKED}>
              <AppFrame
                ref={frameRefs[app]}
                src={src}
                title={navLabel(app)}
                theme={theme}
                initialPath={getLastPath(app)}
                onLoaded={() => frames.onLoaded(app)}
              />
            </div>
          );
        })}
      </main>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/*" element={<Shell />} />
      </Routes>
    </BrowserRouter>
  );
}
