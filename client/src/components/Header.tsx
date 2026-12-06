import { Download, Moon, Radio, ShieldCheck, Sun, Wifi, WifiOff } from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { Badge, cx } from './ui';
import type { ThemeMode } from '../lib/identity';

export function Header({
  theme,
  onToggleTheme,
  onInstall,
  canInstall,
}: {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onInstall: () => void;
  canInstall: boolean;
}) {
  const { connected, signalingLatency, phase, turnAvailable } = useConnect();

  return (
    <header className="sticky top-0 z-40 border-b border-line/60 bg-app/70 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="relative grid h-10 w-10 place-items-center rounded-xl bg-gradient-to-br from-electric via-[#6d5cff] to-violet shadow-[0_10px_30px_-12px_rgba(47,107,255,0.9)]">
            <Radio className="h-5 w-5 text-white" strokeWidth={2.2} />
            <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border-2 border-app bg-mint" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-[0.95rem] font-bold tracking-[0.14em] text-strong">PHONE CONNECT</div>
            <div className="hidden text-[0.65rem] tracking-[0.18em] text-muted sm:block">TWO DEVICES · ONE SECURE CONNECTION</div>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden items-center gap-2 sm:flex">
            <Badge tone={connected ? 'live' : 'warn'} dot={connected}>
              {connected ? 'Signaling online' : 'Signaling offline'}
            </Badge>
            {connected && signalingLatency !== null && (
              <Badge tone="info">
                {connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {signalingLatency} ms
              </Badge>
            )}
            {turnAvailable && (
              <Badge tone="violet">
                <ShieldCheck className="h-3 w-3" /> TURN ready
              </Badge>
            )}
          </div>

          {canInstall && (
            <button type="button" onClick={onInstall} className={cx('btn btn-ghost px-3 py-2 text-xs')} title="Install app">
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">Install</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            className="btn btn-ghost h-10 w-10 !px-0"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          {phase === 'connected' && (
            <Badge tone="live" dot>
              Session live
            </Badge>
          )}
        </div>
      </div>
    </header>
  );
}
