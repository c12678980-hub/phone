import { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowLeft,
  Camera,
  CameraOff,
  Check,
  Hash,
  Loader2,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Timer,
  UserCheck,
} from 'lucide-react';
import { getPreferredPermissionsForForm, useConnect } from '../state/ConnectContext';
import { PERMISSION_LIST, type PermissionKey } from '../lib/types';
import { setPreferredPermissions } from '../lib/identity';
import { Badge, GlassCard, SectionLabel, Toggle, cx } from './ui';

/** The QR link carries the single-use token as ?token=…; older links used ?pair=… */
function readUrlToken(): string | null {
  if (typeof window === 'undefined') return null;
  const params = new URLSearchParams(window.location.search);
  const token = params.get('token') ?? params.get('pair');
  return token && /^[A-Za-z0-9_-]{20,}$/.test(token) ? token : null;
}

export function JoinPanel({ onBack }: { onBack: () => void }) {
  const { join, pendingInfo, error, phase, deviceInfo } = useConnect();
  const [tab, setTab] = useState<'scan' | 'code'>(() => (readUrlToken() ? 'code' : 'scan'));
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [permissions, setPermissions] = useState<PermissionKey[]>(() => getPreferredPermissionsForForm());
  const [submitting, setSubmitting] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const joinedRef = useRef(false);
  const autoJoinRef = useRef(false);
  const urlTokenRef = useRef<string | null>(readUrlToken());

  const stopScan = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    setScanning(false);
  }, []);

  const submitToken = useCallback(
    async (token: string) => {
      if (joinedRef.current) return;
      joinedRef.current = true;
      stopScan();
      setPreferredPermissions(permissions);
      await join({ token, permissions });
      window.setTimeout(() => {
        joinedRef.current = false;
      }, 3000);
    },
    [join, permissions, stopScan],
  );

  useEffect(() => {
    const token = urlTokenRef.current;
    if (!token || autoJoinRef.current) return;
    autoJoinRef.current = true;
    void submitToken(token);
  }, [submitToken]);

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas || video.readyState < 2) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const width = video.videoWidth;
    const height = video.videoHeight;
    if (!width || !height) {
      rafRef.current = requestAnimationFrame(scanFrame);
      return;
    }
    const scale = Math.min(1, 640 / width);
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const result = jsQR(image.data, image.width, image.height, { inversionAttempts: 'dontInvert' });
    if (result?.data) {
      let token: string | null = null;
      try {
        const url = new URL(result.data);
        token = url.searchParams.get('token') ?? url.searchParams.get('pair');
      } catch {
        if (/^[A-Za-z0-9_-]{20,}$/.test(result.data)) token = result.data;
      }
      if (token) {
        void submitToken(token);
        return;
      }
    }
    rafRef.current = requestAnimationFrame(scanFrame);
  }, [submitToken]);

  const startScan = useCallback(async () => {
    setScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError('This browser does not expose a camera API. Enter the six-digit code instead.');
      setTab('code');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => undefined);
      }
      setScanning(true);
      rafRef.current = requestAnimationFrame(scanFrame);
    } catch (err) {
      const name = err instanceof DOMException ? err.name : 'Error';
      setScanError(
        name === 'NotAllowedError'
          ? 'Camera permission was blocked. Allow camera access or type the pairing code.'
          : name === 'NotFoundError'
            ? 'No camera was found on this device. Type the pairing code instead.'
            : 'Camera could not start. Type the pairing code instead.',
      );
    }
  }, [scanFrame]);

  useEffect(() => () => stopScan(), [stopScan]);

  const codeDigits = code.replace(/\D/g, '').slice(0, 6);
  const canSubmit = codeDigits.length === 6 && phase !== 'joining';

  const submitCode = async () => {
    if (!canSubmit) return;
    setSubmitting(true);
    setPreferredPermissions(permissions);
    await join({ code: codeDigits, permissions });
    setSubmitting(false);
  };

  if (phase === 'pending' && pendingInfo) {
    return (
      <div className="mx-auto max-w-lg px-4 py-14 sm:py-20">
        <GlassCard glow="violet" className="p-7 text-center">
          <div className="relative mx-auto grid h-16 w-16 place-items-center">
            <span className="absolute h-16 w-16 animate-[ping_2.4s_ease-out_infinite] rounded-full bg-violet/25" />
            <span className="absolute h-11 w-11 animate-[ping_3s_ease-out_infinite] rounded-full bg-electric/25" />
            <Loader2 className="relative h-7 w-7 animate-spin text-violet-400" />
          </div>
          <h2 className="mt-5 font-display text-xl font-bold text-strong">Waiting for approval</h2>
          <p className="mt-2 text-xs leading-relaxed text-muted">
            <span className="font-semibold text-strong">{pendingInfo.hostName}</span> must approve this request before any
            permission is granted. Keep this screen open.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <Badge tone="info" dot>
              Request pending
            </Badge>
            <Badge tone="idle">
              <Timer className="h-3 w-3" /> {Math.max(0, Math.round((pendingInfo.expiresAt - Date.now()) / 1000))}s
            </Badge>
          </div>
          <div className="mt-5 rounded-xl border border-line bg-white/[0.03] p-3 text-left">
            <div className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Requested permissions</div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {permissions.map((key) => (
                <span key={key} className="rounded-full bg-electric/15 px-2 py-0.5 text-[0.65rem] font-semibold text-electric-400">
                  {PERMISSION_LIST.find((p) => p.key === key)?.label}
                </span>
              ))}
            </div>
          </div>
          <p className="mt-4 text-[0.65rem] text-muted">The host sees your device name, browser and requested access only.</p>
        </GlassCard>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-10">
      <button type="button" onClick={onBack} className="btn btn-ghost mb-5 px-3 py-1.5 text-xs">
        <ArrowLeft className="h-3.5 w-3.5" /> Back
      </button>

      <div className="mb-6">
        <SectionLabel icon={<ScanLine className="h-3.5 w-3.5 text-electric-400" />}>Controller device</SectionLabel>
        <h1 className="mt-2 font-display text-2xl font-bold text-strong sm:text-3xl">Connect to a host device</h1>
        <p className="mt-1 max-w-xl text-xs text-muted sm:text-sm">
          Scan the QR shown on the other phone, or enter its six-digit pairing code. You will choose what to request, and
          the host decides what to grant.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
        <GlassCard glow="blue" className="p-5 sm:p-6">
          <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-line bg-white/[0.03] p-1">
            <button
              type="button"
              onClick={() => setTab('scan')}
              className={cx('rounded-lg px-3 py-2 text-xs font-semibold transition', tab === 'scan' ? 'bg-gradient-to-r from-electric/30 to-violet/30 text-strong' : 'text-muted hover:text-strong')}
            >
              <QrCode className="mr-1.5 inline h-3.5 w-3.5" /> Scan QR
            </button>
            <button
              type="button"
              onClick={() => {
                stopScan();
                setTab('code');
              }}
              className={cx('rounded-lg px-3 py-2 text-xs font-semibold transition', tab === 'code' ? 'bg-gradient-to-r from-electric/30 to-violet/30 text-strong' : 'text-muted hover:text-strong')}
            >
              <Hash className="mr-1.5 inline h-3.5 w-3.5" /> Pairing code
            </button>
          </div>

          {tab === 'scan' ? (
            <div>
              <div className="relative aspect-[4/3] overflow-hidden rounded-2xl border border-line bg-black/60">
                <video ref={videoRef} playsInline muted className="h-full w-full object-cover" />
                <canvas ref={canvasRef} className="hidden" />
                {!scanning && (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-gradient-to-b from-navy-900/70 to-black/80 px-6 text-center">
                    <Camera className="h-8 w-8 text-electric-400" />
                    <p className="text-xs text-muted">Camera scanning needs an HTTPS page and camera permission.</p>
                    <button type="button" onClick={startScan} className="btn btn-primary mt-1 px-4 py-2 text-xs">
                      <Camera className="h-3.5 w-3.5" /> Start camera
                    </button>
                  </div>
                )}
                {scanning && (
                  <>
                    <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-electric/60" />
                    <motion.div
                      aria-hidden
                      initial={{ top: '10%' }}
                      animate={{ top: ['10%', '86%', '10%'] }}
                      transition={{ duration: 2.6, repeat: Infinity, ease: 'easeInOut' }}
                      className="pointer-events-none absolute inset-x-8 h-16 rounded-full bg-gradient-to-b from-transparent via-cyan/25 to-transparent"
                    />
                    <button
                      type="button"
                      onClick={stopScan}
                      className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-white/20 bg-black/60 px-3 py-1.5 text-[0.68rem] text-white backdrop-blur"
                    >
                      <CameraOff className="mr-1 inline h-3 w-3" /> Stop camera
                    </button>
                  </>
                )}
              </div>
              {scanError && (
                <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber/30 bg-amber/10 px-3 py-2 text-[0.7rem] text-amber">
                  <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                  <span>{scanError}</span>
                </div>
              )}
            </div>
          ) : (
            <div>
              <label htmlFor="pairing-code" className="text-[0.68rem] font-semibold uppercase tracking-[0.14em] text-muted">
                Six-digit pairing code
              </label>
              <input
                id="pairing-code"
                value={codeDigits}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void submitCode();
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="000000"
                className="mt-2 w-full rounded-xl border border-line bg-white/[0.04] px-4 py-3 text-center font-display text-2xl tracking-[0.5em] text-strong outline-none transition placeholder:text-muted/50 focus:border-electric/60 focus:ring-2 focus:ring-electric/20"
              />
              <button type="button" onClick={submitCode} disabled={!canSubmit} className="btn btn-primary mt-3 w-full py-2.5 text-sm">
                {phase === 'joining' || submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
                Request connection
              </button>
              <p className="mt-2 text-center text-[0.65rem] text-muted">Codes expire after five minutes and work once.</p>
            </div>
          )}

          {error && (
            <div className="mt-3 flex items-start gap-2 rounded-xl border border-rose/30 bg-rose/10 px-3 py-2 text-[0.7rem] text-rose">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}
        </GlassCard>

        <div className="space-y-4">
          <GlassCard className="p-5">
            <div className="flex items-center justify-between">
              <SectionLabel icon={<ShieldCheck className="h-3.5 w-3.5 text-mint" />}>Request permissions</SectionLabel>
              <Badge tone="info">{permissions.length} selected</Badge>
            </div>
            <div className="mt-3 space-y-2">
              {PERMISSION_LIST.map((permission) => {
                const active = permissions.includes(permission.key);
                return (
                  <div key={permission.key} className="flex items-start gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-strong">
                        {permission.label}
                        {permission.risk === 'high' && <span className="text-[0.55rem] uppercase tracking-wider text-rose">sensitive</span>}
                      </div>
                      <p className="mt-0.5 text-[0.65rem] leading-relaxed text-muted">{permission.description}</p>
                    </div>
                    <Toggle
                      checked={active}
                      label={`Request ${permission.label}`}
                      onChange={(next) =>
                        setPermissions((prev) => (next ? [...prev, permission.key] : prev.filter((key) => key !== permission.key)))
                      }
                    />
                  </div>
                );
              })}
            </div>
            <p className="mt-3 text-[0.65rem] leading-relaxed text-muted">
              The host can grant fewer permissions than you ask for. Nothing is captured until the host approves and the
              browser itself prompts.
            </p>
          </GlassCard>

          <GlassCard className="p-5">
            <SectionLabel icon={<UserCheck className="h-3.5 w-3.5 text-electric-400" />}>Your device</SectionLabel>
            <div className="mt-3 grid grid-cols-2 gap-2 text-[0.7rem]">
              {[
                ['Name', deviceInfo.name],
                ['Browser', deviceInfo.browser],
                ['System', deviceInfo.os],
                ['Screen', deviceInfo.screen],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg border border-line bg-white/[0.03] px-2.5 py-2">
                  <div className="text-[0.58rem] uppercase tracking-[0.12em] text-muted">{label}</div>
                  <div className="truncate font-semibold text-strong">{value}</div>
                </div>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 text-[0.65rem] text-muted">
              <Check className="h-3.5 w-3.5 text-mint" /> Identity is generated on this device, not an account.
            </div>
          </GlassCard>
        </div>
      </div>
    </div>
  );
}
