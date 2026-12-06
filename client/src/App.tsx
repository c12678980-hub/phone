import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, RotateCcw, ShieldCheck, Sparkles, Timer } from 'lucide-react';
import { useTheme } from './hooks/useTheme';
import { useConnect } from './state/ConnectContext';
import { Background } from './components/Background';
import { Header } from './components/Header';
import { Landing } from './components/Landing';
import { HostPanel } from './components/HostPanel';
import { JoinPanel } from './components/JoinPanel';
import { ApprovalSheet } from './components/ApprovalSheet';
import { Dashboard } from './components/Dashboard';
import { NoticeToast } from './components/NoticeToast';
import { GlassCard } from './components/ui';

type Screen = 'home' | 'host' | 'join';

/** Deep links: /join?token=… (QR scanned by the phone camera) and /host or ?mode=host. */
function screenFromLocation(): Screen {
  if (typeof window === 'undefined') return 'home';
  const { pathname, search } = window.location;
  const mode = new URLSearchParams(search).get('mode');
  if (pathname.startsWith('/join') || mode === 'join') return 'join';
  if (pathname.startsWith('/host') || mode === 'host') return 'host';
  return 'home';
}

let deepLinkHostStarted = false;

interface InstallPrompt extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function EndedView() {
  const { endReason, reset, history, logs, role, peerDevice } = useConnect();
  const last = history[0];

  return (
    <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="mx-auto max-w-2xl">
      <GlassCard className="p-6 text-center sm:p-8">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-mint/30 bg-mint/10 text-mint">
          <ShieldCheck className="h-6 w-6" />
        </div>
        <h2 className="mt-4 text-xl font-semibold text-strong">Session ended securely</h2>
        <p className="mt-1 text-sm text-muted">{endReason || 'The connection was closed.'}</p>

        <div className="mt-5 grid grid-cols-2 gap-2 text-left sm:grid-cols-4">
          <div className="rounded-xl border border-line bg-white/[0.03] px-3 py-2">
            <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Peer</div>
            <div className="truncate text-xs font-semibold text-strong">{peerDevice?.name ?? '—'}</div>
          </div>
          <div className="rounded-xl border border-line bg-white/[0.03] px-3 py-2">
            <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Role</div>
            <div className="text-xs font-semibold capitalize text-strong">{role ?? '—'}</div>
          </div>
          <div className="rounded-xl border border-line bg-white/[0.03] px-3 py-2">
            <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Duration</div>
            <div className="text-xs font-semibold text-strong">
              {last ? `${Math.max(1, Math.round(last.durationSeconds / 60))} min` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-white/[0.03] px-3 py-2">
            <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Camera / mic</div>
            <div className="text-xs font-semibold text-strong">Released</div>
          </div>
        </div>

        <p className="mt-4 text-[0.68rem] leading-relaxed text-muted">
          Every media track, data channel and short-lived token was torn down. Nothing from this session is kept on the
          server.
        </p>

        {logs.length > 0 && (
          <details className="mt-4 rounded-xl border border-line bg-white/[0.02] p-3 text-left">
            <summary className="cursor-pointer text-[0.68rem] font-semibold text-strong">Session log ({logs.length})</summary>
            <ul className="mt-2 max-h-48 space-y-1 overflow-auto scroll-thin">
              {logs.map((entry) => (
                <li key={entry.id} className="flex gap-2 font-mono text-[0.6rem] text-muted">
                  <span className="shrink-0 text-slate-500">{new Date(entry.at).toLocaleTimeString()}</span>
                  <span
                    className={
                      entry.level === 'error'
                        ? 'text-rose'
                        : entry.level === 'warn'
                          ? 'text-amber'
                          : entry.level === 'success'
                            ? 'text-mint'
                            : 'text-muted'
                    }
                  >
                    {entry.text}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}

        <button type="button" onClick={reset} className="btn btn-primary mt-5 w-full py-2.5 text-sm">
          <RotateCcw className="h-4 w-4" /> Start a new session
        </button>
      </GlassCard>
    </motion.div>
  );
}

export default function App() {
  const { theme, toggle } = useTheme();
  const { phase, error, startHosting, reset } = useConnect();
  const [screen, setScreen] = useState<Screen>(screenFromLocation);
  const [installEvent, setInstallEvent] = useState<InstallPrompt | null>(null);

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault();
      setInstallEvent(event as InstallPrompt);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const lastPhase = useRef(phase);
  useEffect(() => {
    if (lastPhase.current === phase) return;
    lastPhase.current = phase;
    if (phase === 'idle' || phase === 'ended') setScreen('home');
    if (phase === 'waiting' || phase === 'creating') setScreen('host');
    if (phase === 'incoming' || phase === 'connected') {
      // A pairing token is single use: keep it out of the address bar once it is spent.
      if (window.location.pathname !== '/' || window.location.search) {
        window.history.replaceState(null, '', '/');
      }
    }
  }, [phase]);

  useEffect(() => {
    if (deepLinkHostStarted) return;
    if (!window.location.pathname.startsWith('/host') && new URLSearchParams(window.location.search).get('mode') !== 'host') {
      return;
    }
    deepLinkHostStarted = true;
    setScreen('host');
    void startHosting();
  }, [startHosting]);

  const install = async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    setInstallEvent(null);
  };

  const beginHosting = async () => {
    setScreen('host');
    await startHosting();
  };

  const showDashboard = phase === 'connected';
  const showApproval = phase === 'incoming';
  const showEnded = phase === 'ended';

  return (
    <div className="relative min-h-dvh">
      <Background />
      <NoticeToast />
      <Header theme={theme} onToggleTheme={toggle} onInstall={install} canInstall={Boolean(installEvent)} />

      <main className="mx-auto w-full max-w-7xl px-3 pb-16 pt-4 sm:px-5 sm:pt-6">
        {error && phase !== 'connected' && screen !== 'join' && (
          <div className="mb-3 rounded-xl border border-rose/35 bg-rose/10 px-3.5 py-2.5 text-[0.72rem] text-rose">{error}</div>
        )}

        <AnimatePresence mode="wait">
          {showDashboard ? (
            <motion.div key="dashboard" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <Dashboard />
            </motion.div>
          ) : showEnded ? (
            <div key="ended">
              <EndedView />
            </div>
          ) : screen === 'host' ? (
            <motion.div key="host" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <div className="mx-auto max-w-3xl">
                <button
                  type="button"
                  onClick={() => {
                    reset();
                    setScreen('home');
                  }}
                  className="mb-3 inline-flex items-center gap-1.5 text-[0.7rem] font-semibold text-muted transition hover:text-strong"
                >
                  <ArrowLeft className="h-3.5 w-3.5" /> Back
                </button>
                <HostPanel />
              </div>
            </motion.div>
          ) : screen === 'join' ? (
            <motion.div key="join" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
              <JoinPanel onBack={() => setScreen('home')} />
            </motion.div>
          ) : (
            <motion.div key="home" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <Landing onHost={beginHosting} onJoin={() => setScreen('join')} />
            </motion.div>
          )}
        </AnimatePresence>

        {showApproval && <ApprovalSheet />}
      </main>

      <footer className="mx-auto w-full max-w-7xl px-4 pb-8 text-center text-[0.62rem] leading-relaxed text-muted">
        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
          <span className="inline-flex items-center gap-1">
            <ShieldCheck className="h-3 w-3 text-mint" /> DTLS-SRTP media · short-lived tokens
          </span>
          <span className="inline-flex items-center gap-1">
            <Timer className="h-3 w-3" /> Sessions expire automatically
          </span>
          <span className="inline-flex items-center gap-1">
            <Sparkles className="h-3 w-3 text-violet-400" /> Phone Connect
          </span>
        </div>
        <p className="mx-auto mt-2 max-w-2xl">
          Phone Connect uses browser APIs only. It never performs full-device remote control — that requires a native
          companion app with OS-level accessibility permissions.
        </p>
      </footer>
    </div>
  );
}
