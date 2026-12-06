import { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { motion } from 'framer-motion';
import {
  Copy,
  Check,
  Link2,
  QrCode as QrIcon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Timer,
  UserCheck,
  X,
  Zap,
} from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { Badge, CopyButton, GlassCard, SectionLabel } from './ui';

export function HostPanel() {
  const { pairing, regenerate, cancelHosting, trusted, deviceInfo, pairingTtlSeconds } = useConnect();
  const [qr, setQr] = useState<string>('');
  const [remaining, setRemaining] = useState(pairingTtlSeconds);
  const [copiedCode, setCopiedCode] = useState(false);
  const copiedTimer = useRef<number | null>(null);

  useEffect(() => {
    if (!pairing) return;
    let cancelled = false;
    QRCode.toDataURL(pairing.joinUrl, {
      width: 560,
      margin: 1,
      errorCorrectionLevel: 'M',
      color: { dark: '#050a1c', light: '#ffffff' },
    })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {
        if (!cancelled) setQr('');
      });
    return () => {
      cancelled = true;
    };
  }, [pairing]);

  useEffect(() => {
    if (!pairing) return;
    const tick = () => setRemaining(Math.max(0, Math.round((pairing.expiresAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [pairing]);

  const progress = useMemo(() => Math.max(0, Math.min(100, (remaining / pairingTtlSeconds) * 100)), [remaining, pairingTtlSeconds]);
  const digits = (pairing?.code ?? '------').split('');

  if (!pairing) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <RefreshCw className="mx-auto h-6 w-6 animate-spin text-electric-400" />
        <p className="mt-3 text-sm text-muted">Creating a secure pairing session…</p>
      </div>
    );
  }

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(pairing.code);
      setCopiedCode(true);
      if (copiedTimer.current) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopiedCode(false), 1600);
    } catch {
      setCopiedCode(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <SectionLabel icon={<QrIcon className="h-3.5 w-3.5 text-electric-400" />}>Host device</SectionLabel>
          <h1 className="mt-2 font-display text-2xl font-bold text-strong sm:text-3xl">Waiting for a controller</h1>
          <p className="mt-1 max-w-xl text-xs text-muted sm:text-sm">
            Scan the code or enter the six digits on the other phone. Nothing is shared until you approve the request.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge tone={remaining > 0 ? 'info' : 'danger'} dot={remaining > 0}>
            {remaining > 0 ? `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, '0')} remaining` : 'Code expired'}
          </Badge>
          <button type="button" onClick={regenerate} className="btn btn-ghost px-3 py-2 text-xs">
            <RefreshCw className="h-3.5 w-3.5" /> New code
          </button>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[0.95fr_1.05fr]">
        <GlassCard glow="blue" className="p-5 sm:p-6">
          <div className="flex items-center justify-between">
            <SectionLabel>Pairing QR</SectionLabel>
            <Badge tone="live" dot>
              Live
            </Badge>
          </div>

          <div className="relative mx-auto mt-4 w-full max-w-[19rem]">
            <div className="absolute -inset-3 rounded-[1.6rem] bg-gradient-to-br from-electric/25 via-violet/20 to-cyan/20 blur-xl" />
            <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-white p-3">
              {qr ? (
                <img src={qr} alt="Pairing QR code" className="block w-full rounded-lg" />
              ) : (
                <div className="grid aspect-square w-full place-items-center rounded-lg bg-slate-100">
                  <QrIcon className="h-10 w-10 animate-pulse text-slate-400" />
                </div>
              )}
              <motion.div
                aria-hidden
                initial={{ top: '0%' }}
                animate={{ top: ['2%', '94%', '2%'] }}
                transition={{ duration: 3.6, repeat: Infinity, ease: 'easeInOut' }}
                className="pointer-events-none absolute inset-x-3 h-10 rounded-full bg-gradient-to-b from-transparent via-cyan/25 to-transparent"
              />
            </div>
          </div>

          <div className="mt-5">
            <SectionLabel icon={<Timer className="h-3.5 w-3.5" />}>Token validity</SectionLabel>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full rounded-full bg-gradient-to-r from-electric via-violet to-cyan transition-[width] duration-1000"
                style={{ width: `${progress}%` }}
              />
            </div>
            <div className="mt-2 flex items-center justify-between text-[0.65rem] text-muted">
              <span>Single use · expires automatically</span>
              <span>{remaining}s</span>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-3 py-2">
              <Link2 className="h-3.5 w-3.5 shrink-0 text-electric-400" />
              <span className="min-w-0 flex-1 truncate text-[0.7rem] text-muted">{pairing.joinUrl}</span>
              <CopyButton value={pairing.joinUrl} label="Link" />
            </div>
            <div className="flex items-center gap-2 rounded-xl border border-line bg-white/[0.03] px-3 py-2">
              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-mint" />
              <span className="min-w-0 flex-1 truncate text-[0.7rem] text-muted">Token: {pairing.token.slice(0, 12)}…</span>
              <Badge tone="live">expiring</Badge>
            </div>
          </div>
        </GlassCard>

        <div className="space-y-4">
          <GlassCard className="p-5 sm:p-6">
            <SectionLabel icon={<Zap className="h-3.5 w-3.5 text-violet-400" />}>Pairing code</SectionLabel>
            <button
              type="button"
              onClick={copyCode}
              className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-2xl border border-line bg-gradient-to-b from-white/[0.06] to-white/[0.02] px-2 py-4 transition hover:border-electric/40"
              title="Tap to copy"
            >
              {digits.map((digit, index) => (
                <span key={`${digit}-${index}`} className="font-display text-3xl font-bold tracking-[0.15em] text-strong sm:text-4xl">
                  {digit}
                </span>
              ))}
              <span className="ml-2 text-muted">{copiedCode ? <Check className="h-4 w-4 text-mint" /> : <Copy className="h-4 w-4" />}</span>
            </button>
            <p className="mt-2 text-center text-[0.68rem] text-muted">Type these six digits on the controller device</p>

            <div className="mt-5 flex items-center gap-3 rounded-xl border border-electric/25 bg-electric/[0.07] px-3 py-3">
              <div className="relative flex h-9 w-9 items-center justify-center">
                <span className="absolute h-9 w-9 animate-[ping_2s_ease-out_infinite] rounded-full bg-electric/25" />
                <span className="absolute h-5 w-5 animate-[ping_2.4s_ease-out_infinite] rounded-full bg-violet/30" />
                <Smartphone className="relative h-4 w-4 text-electric-400" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-strong">Listening for connection requests</div>
                <div className="text-[0.65rem] text-muted">You will see the requester and every requested permission before anything starts.</div>
              </div>
            </div>

            <button type="button" onClick={cancelHosting} className="btn btn-ghost mt-4 w-full py-2.5 text-xs">
              <X className="h-3.5 w-3.5" /> Cancel hosting
            </button>
          </GlassCard>

          <GlassCard className="p-5">
            <SectionLabel icon={<UserCheck className="h-3.5 w-3.5 text-mint" />}>Authorized devices</SectionLabel>
            {trusted.length === 0 ? (
              <p className="mt-2 text-xs leading-relaxed text-muted">
                No saved devices yet. When you approve a request you can remember the device so it is recognized next
                time — approval is still required for every new session.
              </p>
            ) : (
              <ul className="mt-3 space-y-2">
                {trusted.slice(0, 4).map((device) => (
                  <li key={device.deviceId} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2">
                    <div className="min-w-0">
                      <div className="truncate text-xs font-semibold text-strong">{device.name}</div>
                      <div className="truncate text-[0.62rem] text-muted">
                        {device.type} · {device.permissions.length} permissions
                      </div>
                    </div>
                    <span className="shrink-0 text-[0.6rem] text-muted">{new Date(device.lastSeen).toLocaleDateString()}</span>
                  </li>
                ))}
              </ul>
            )}
          </GlassCard>

          <GlassCard className="p-4">
            <div className="flex items-center gap-2 text-[0.68rem] text-muted">
              <Smartphone className="h-3.5 w-3.5 text-electric-400" />
              This device: <span className="font-semibold text-strong">{deviceInfo.name}</span>
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
