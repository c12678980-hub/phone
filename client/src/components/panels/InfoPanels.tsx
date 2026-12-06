import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BatteryCharging,
  BatteryMedium,
  Clock,
  Cpu,
  Globe2,
  History,
  Info,
  Laptop,
  Link2,
  Lock,
  RefreshCw,
  ShieldCheck,
  ShieldOff,
  Signal,
  Smartphone,
  Sparkles,
  Tablet,
  Trash2,
  Wifi,
} from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { PERMISSION_LIST, type PermissionKey } from '../lib/types';
import { Badge, EmptyState, GlassCard, SectionLabel, Stat, Toggle, cx } from './ui';

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}h ${m}m ${s}s` : `${m}m ${s}s`;
}

export function DevicePanel() {
  const { peerDevice, deviceInfo, role, permissions, sessionStartedAt, sessionDeadline, extendSession, nickname, updateNickname } =
    useConnect();
  const [now, setNow] = useState(Date.now());
  const [draft, setDraft] = useState(nickname);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => setDraft(nickname), [nickname]);

  const peer = peerDevice?.info ?? {};
  const sharesDeviceInfo = permissions.includes('deviceInfo');
  const remaining = sessionDeadline ? Math.max(0, sessionDeadline - now) : null;

  const typeIcon =
    peer.type === 'tablet' ? <Tablet className="h-4 w-4" /> : peer.type === 'desktop' ? <Laptop className="h-4 w-4" /> : <Smartphone className="h-4 w-4" />;

  return (
    <div className="space-y-3">
      <GlassCard className="p-4">
        <div className="flex items-center justify-between">
          <SectionLabel icon={<Info className="h-3.5 w-3.5 text-electric-400" />}>Connected device</SectionLabel>
          <Badge tone={sharesDeviceInfo ? 'info' : 'warn'}>{sharesDeviceInfo ? 'Shared' : 'Limited'}</Badge>
        </div>

        <div className="mt-3 flex items-center gap-3">
          <div className="grid h-11 w-11 place-items-center rounded-xl border border-violet/35 bg-violet/15 text-violet-400">{typeIcon}</div>
          <div className="min-w-0">
            <div className="truncate text-sm font-semibold text-strong">{peerDevice?.name ?? 'Unknown device'}</div>
            <div className="text-[0.66rem] text-muted">
              {role === 'host' ? 'Controller' : 'Host'} · {String(peer.browser ?? '—')} · {String(peer.os ?? '—')}
            </div>
          </div>
        </div>

        {sharesDeviceInfo ? (
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Stat label="Screen" value={String(peer.screen ?? '—')} />
            <Stat label="Pixel ratio" value={peer.dpr ? `${peer.dpr}×` : '—'} />
            <Stat label="Network" value={String(peer.networkType ?? '—')} />
            <Stat
              label="Battery"
              value={peer.batteryLevel !== null && peer.batteryLevel !== undefined ? `${Math.round(peer.batteryLevel * 100)}%` : 'Not exposed'}
              icon={peer.batteryLevel ? <BatteryMedium className="h-3 w-3" /> : <BatteryCharging className="h-3 w-3" />}
            />
            <Stat label="Cores" value={peer.cores ? String(peer.cores) : '—'} icon={<Cpu className="h-3 w-3" />} />
            <Stat label="Language" value={String(peer.language ?? '—')} icon={<Globe2 className="h-3 w-3" />} />
          </div>
        ) : (
          <p className="mt-3 rounded-lg border border-amber/25 bg-amber/10 px-3 py-2 text-[0.66rem] text-amber">
            Device information was not granted, so only the device name and connection state are shown.
          </p>
        )}
      </GlassCard>

      <GlassCard className="p-4">
        <SectionLabel icon={<Clock className="h-3.5 w-3.5 text-mint" />}>This session</SectionLabel>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Stat label="Duration" value={sessionStartedAt ? formatDuration(now - sessionStartedAt) : '—'} />
          <Stat label="Expires in" value={remaining !== null ? formatDuration(remaining) : '—'} />
        </div>
        <button type="button" onClick={extendSession} className="btn btn-ghost mt-2 w-full py-1.5 text-[0.68rem]">
          <RefreshCw className="h-3 w-3" /> Extend session
        </button>
      </GlassCard>

      <GlassCard className="p-4">
        <SectionLabel icon={<Smartphone className="h-3.5 w-3.5 text-cyan" />}>This device</SectionLabel>
        <div className="mt-3 flex gap-2">
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value.slice(0, 28))}
            placeholder="Device nickname"
            className="min-w-0 flex-1 rounded-lg border border-line bg-white/[0.04] px-3 py-2 text-xs text-strong outline-none focus:border-electric/50"
          />
          <button
            type="button"
            onClick={() => updateNickname(draft.trim())}
            disabled={!draft.trim() || draft.trim() === nickname}
            className="btn btn-ghost px-3 py-2 text-xs"
          >
            Save
          </button>
        </div>
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Stat label="Browser" value={deviceInfo.browser} />
          <Stat label="OS" value={deviceInfo.os} />
          <Stat label="Screen" value={deviceInfo.screen} />
          <Stat label="Secure" value={deviceInfo.secureContext ? 'HTTPS' : 'Insecure'} icon={<Lock className="h-3 w-3" />} />
        </div>
      </GlassCard>
    </div>
  );
}

export function PermissionsPanel() {
  const { permissions, revokePermission } = useConnect();

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between">
        <SectionLabel icon={<ShieldCheck className="h-3.5 w-3.5 text-mint" />}>Active permissions</SectionLabel>
        <Badge tone="violet">{permissions.length} live</Badge>
      </div>
      <div className="mt-3 space-y-1.5">
        {PERMISSION_LIST.map((permission) => {
          const active = permissions.includes(permission.key);
          return (
            <div
              key={permission.key}
              className={cx(
                'flex items-center gap-2 rounded-lg border px-2.5 py-2',
                active ? 'border-mint/25 bg-mint/[0.06]' : 'border-line bg-white/[0.02] opacity-60',
              )}
            >
              <span className={cx('h-1.5 w-1.5 shrink-0 rounded-full', active ? 'bg-mint' : 'bg-slate-600')} />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[0.7rem] font-semibold text-strong">{permission.label}</div>
                <div className="truncate text-[0.6rem] text-muted">{active ? 'Granted for this session' : 'Not granted'}</div>
              </div>
              {active && (
                <button
                  type="button"
                  onClick={() => revokePermission(permission.key as PermissionKey)}
                  className="rounded-md border border-rose/30 px-2 py-1 text-[0.6rem] font-semibold text-rose transition hover:bg-rose/10"
                  title={`Revoke ${permission.label}`}
                >
                  <ShieldOff className="mr-1 inline h-3 w-3" /> Revoke
                </button>
              )}
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[0.6rem] leading-relaxed text-muted">
        Revoking is immediate: the media track stops and the peer is told which permission was removed.
      </p>
    </GlassCard>
  );
}

export function DiagnosticsPanel() {
  const { stats, quality, turnAvailable, signalingLatency, measureDiagnostics, deviceInfo } = useConnect();
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<string[]>([]);

  const run = async () => {
    setBusy(true);
    try {
      setResults(await measureDiagnostics());
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between">
        <SectionLabel icon={<Activity className="h-3.5 w-3.5 text-amber" />}>Network diagnostics</SectionLabel>
        <Badge tone={turnAvailable ? 'mint' : 'warn'}>{turnAvailable ? 'TURN configured' : 'STUN only'}</Badge>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Round trip" value={stats.rttMs !== null ? `${stats.rttMs} ms` : '—'} />
        <Stat label="Jitter" value={stats.jitterMs !== null ? `${stats.jitterMs} ms` : '—'} />
        <Stat label="Bitrate" value={stats.bitrateBps ? `${Math.round(stats.bitrateBps / 1000)} kbps` : '—'} />
        <Stat label="Packet loss" value={String(stats.packetsLost)} />
        <Stat label="Path" value={stats.transport === 'relay' ? 'TURN relay' : stats.transport === 'direct' ? 'Direct P2P' : 'Unknown'} icon={<Signal className="h-3 w-3" />} />
        <Stat label="Signaling" value={signalingLatency !== null ? `${signalingLatency} ms` : '—'} />
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <Stat label="Profile" value={quality} />
        <Stat label="Link type" value={deviceInfo.networkType} icon={<Wifi className="h-3 w-3" />} />
      </div>

      <button type="button" onClick={run} disabled={busy} className="btn btn-ghost mt-3 w-full py-1.5 text-[0.68rem]">
        <RefreshCw className={cx('h-3 w-3', busy && 'animate-spin')} /> {busy ? 'Measuring…' : 'Run connectivity test'}
      </button>

      {results.length > 0 && (
        <ul className="mt-2 space-y-1">
          {results.map((line, index) => (
            <li key={index} className="rounded-md border border-line bg-white/[0.02] px-2.5 py-1.5 text-[0.62rem] text-muted">
              {line}
            </li>
          ))}
        </ul>
      )}

      {!turnAvailable && (
        <p className="mt-2 rounded-lg border border-amber/25 bg-amber/10 px-3 py-2 text-[0.62rem] leading-relaxed text-amber">
          No TURN server configured. Most home Wi-Fi and mobile-data pairs still connect directly, but symmetric NATs and
          strict corporate networks will fail. Add TURN_URL / TURN_USERNAME / TURN_CREDENTIAL to the server environment.
        </p>
      )}
    </GlassCard>
  );
}

export function HistoryPanel() {
  const { history, trusted, clearHistory, forgetDevice, refreshCloudHistory, cloudEnabled } = useConnect();
  const [refreshing, setRefreshing] = useState(false);

  const totals = useMemo(() => {
    const seconds = history.reduce((sum, entry) => sum + entry.durationSeconds, 0);
    return { sessions: history.length, minutes: Math.round(seconds / 60) };
  }, [history]);

  return (
    <div className="space-y-3">
      <GlassCard className="p-4">
        <div className="flex items-center justify-between">
          <SectionLabel icon={<History className="h-3.5 w-3.5 text-violet-400" />}>Connection history</SectionLabel>
          <div className="flex items-center gap-1.5">
            <Badge tone={cloudEnabled ? 'info' : 'idle'}>{cloudEnabled ? 'Cloud sync' : 'Local only'}</Badge>
            {history.length > 0 && (
              <button type="button" onClick={clearHistory} className="btn btn-ghost px-2 py-1 text-[0.6rem]">
                <Trash2 className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="mt-2 grid grid-cols-2 gap-2">
          <Stat label="Sessions" value={String(totals.sessions)} />
          <Stat label="Total time" value={`${totals.minutes} min`} />
        </div>

        {history.length === 0 ? (
          <p className="mt-3 rounded-lg border border-line bg-white/[0.02] px-3 py-4 text-center text-[0.66rem] text-muted">
            No completed sessions yet. History is stored on this device only.
          </p>
        ) : (
          <ul className="mt-3 max-h-64 space-y-1.5 overflow-auto scroll-thin">
            {history.map((entry) => (
              <li key={entry.id} className="rounded-lg border border-line bg-white/[0.03] px-3 py-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate text-[0.7rem] font-semibold text-strong">{entry.peerName}</span>
                  <span className="shrink-0 text-[0.6rem] text-muted">{new Date(entry.endedAt).toLocaleString()}</span>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[0.6rem] text-muted">
                  <span className="capitalize">{entry.role}</span>
                  <span>·</span>
                  <span>{formatDuration(entry.durationSeconds * 1000)}</span>
                  <span>·</span>
                  <span>{entry.permissions.length} permissions</span>
                  {entry.cloud && <Badge tone="info">cloud</Badge>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {cloudEnabled && (
          <button
            type="button"
            onClick={async () => {
              setRefreshing(true);
              try {
                await refreshCloudHistory();
              } finally {
                setRefreshing(false);
              }
            }}
            disabled={refreshing}
            className="btn btn-ghost mt-2 w-full py-1.5 text-[0.66rem]"
          >
            <RefreshCw className={cx('h-3 w-3', refreshing && 'animate-spin')} /> Sync history from Supabase
          </button>
        )}
      </GlassCard>

      <GlassCard className="p-4">
        <SectionLabel icon={<Sparkles className="h-3.5 w-3.5 text-cyan" />}>Trusted device profiles</SectionLabel>
        {trusted.length === 0 ? (
          <EmptyState
            icon={<Link2 className="h-6 w-6" />}
            title="No saved devices"
            detail="Approve a connection with “remember this device” to keep a local profile for faster review."
          />
        ) : (
          <ul className="mt-3 space-y-1.5">
            {trusted.map((device) => (
              <li key={device.deviceId} className="flex items-center gap-2 rounded-lg border border-line bg-white/[0.03] px-3 py-2">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[0.7rem] font-semibold text-strong">{device.name}</div>
                  <div className="text-[0.6rem] text-muted">
                    {device.type} · last seen {new Date(device.lastSeen).toLocaleDateString()}
                  </div>
                </div>
                <button type="button" onClick={() => forgetDevice(device.deviceId)} className="text-[0.6rem] font-semibold text-rose hover:underline">
                  Forget
                </button>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[0.6rem] leading-relaxed text-muted">
          Saved profiles never bypass consent — the host still approves every session.
        </p>
      </GlassCard>
    </div>
  );
}
