import { useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Activity,
  BellRing,
  Camera,
  CameraOff,
  ChevronRight,
  FileUp,
  Gauge,
  Hand,
  History,
  LogOut,
  Mic,
  MicOff,
  MonitorSmartphone,
  Radio,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Volume2,
  Wifi,
  Zap,
} from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { PERMISSION_LIST, QUALITY_PRESETS, type Quality, type RemoteCommand } from '../lib/types';
import { Badge, GlassCard, Modal, SectionLabel, Stat, cx } from './ui';
import { AudioCard, CameraPanel, ScreenPanel } from './panels/MediaPanels';
import { FilesPanel } from './panels/FilesPanel';
import { DevicePanel, DiagnosticsPanel, HistoryPanel, PermissionsPanel } from './panels/InfoPanels';

const TABS = [
  { key: 'live', label: 'Live', icon: Radio },
  { key: 'media', label: 'Media', icon: Camera },
  { key: 'files', label: 'Files', icon: FileUp },
  { key: 'device', label: 'Device', icon: Smartphone },
  { key: 'diagnostics', label: 'Diagnostics', icon: Activity },
  { key: 'history', label: 'History', icon: History },
] as const;

type TabKey = (typeof TABS)[number]['key'];

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return [h > 0 ? `${h}h` : null, `${String(m).padStart(h > 0 ? 2 : 1, '0')}m`, `${String(s).padStart(2, '0')}s`]
    .filter(Boolean)
    .join(' ');
}

function ConnectionBar() {
  const { peerDevice, role, status, quality, stats, sessionStartedAt, sessionDeadline, disconnect, permissions } = useConnect();
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const remaining = sessionDeadline ? Math.max(0, sessionDeadline - now) : null;
  const qualityTone = status !== 'connected' ? 'warn' : stats.transport === 'relay' ? 'info' : 'live';

  return (
    <GlassCard className="relative overflow-hidden p-4 sm:p-5">
      <div className="pointer-events-none absolute -right-16 -top-20 h-48 w-48 rounded-full bg-electric/20 blur-3xl" />
      <div className="relative flex flex-wrap items-center gap-3">
        <div className="relative">
          <div className="grid h-12 w-12 place-items-center rounded-2xl border border-electric/40 bg-gradient-to-br from-electric/25 to-violet/25 text-white">
            {role === 'host' ? <Smartphone className="h-5 w-5" /> : <MonitorSmartphone className="h-5 w-5" />}
          </div>
          <span
            className={cx(
              'absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-app',
              status === 'connected' ? 'bg-mint' : status === 'connecting' ? 'bg-amber' : 'bg-rose',
            )}
          />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-strong">{peerDevice?.name ?? 'Connecting…'}</span>
            <Badge tone={qualityTone} dot={status === 'connected'}>
              {status === 'connected' ? 'Secured' : status}
            </Badge>
          </div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[0.65rem] text-muted">
            <span className="capitalize">{role} mode</span>
            <span>·</span>
            <span>{stats.transport === 'relay' ? 'TURN relay' : stats.transport === 'direct' ? 'Direct P2P' : 'Path pending'}</span>
            <span>·</span>
            <span>{QUALITY_PRESETS[quality].label}</span>
            {permissions.length > 0 && (
              <>
                <span>·</span>
                <span>{permissions.length} permissions</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="hidden rounded-xl border border-line bg-white/[0.03] px-3 py-1.5 text-center sm:block">
            <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Session</div>
            <div className="font-mono text-xs font-semibold text-strong">
              {sessionStartedAt ? formatDuration(now - sessionStartedAt) : '00m 00s'}
            </div>
          </div>
          {remaining !== null && (
            <div className="hidden rounded-xl border border-line bg-white/[0.03] px-3 py-1.5 text-center md:block">
              <div className="text-[0.55rem] uppercase tracking-[0.14em] text-muted">Auto-end</div>
              <div className="font-mono text-xs font-semibold text-amber">{formatDuration(remaining)}</div>
            </div>
          )}
          <button type="button" onClick={() => disconnect('Ended by you')} className="btn btn-danger px-3 py-2 text-xs">
            <LogOut className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Disconnect</span>
          </button>
        </div>
      </div>
    </GlassCard>
  );
}

function RemoteActions() {
  const { role, permissions, media, runRemoteAction, quality, setQuality, showNotice, status } = useConnect();
  const canControl = permissions.includes('remoteControl');
  const canScreen = permissions.includes('screen');
  const canCamera = permissions.includes('camera');
  const canMic = permissions.includes('microphone');
  const [message, setMessage] = useState('');

  const send = (command: RemoteCommand) => {
    if (status !== 'connected') return;
    runRemoteAction(command);
  };

  const actions = useMemo(
    () => [
      {
        key: 'screen',
        label: media.screen ? 'Stop screen' : 'Start screen',
        icon: media.screen ? MonitorSmartphone : MonitorSmartphone,
        enabled: canScreen,
        run: () => send(media.screen ? { type: 'screen:stop' } : { type: 'screen:start' }),
        active: media.screen,
      },
      {
        key: 'camera',
        label: media.camera ? 'Stop camera' : 'Start camera',
        icon: media.camera ? CameraOff : Camera,
        enabled: canCamera,
        run: () => send(media.camera ? { type: 'camera:stop' } : { type: 'camera:start', facing: 'environment' }),
        active: media.camera,
      },
      {
        key: 'switch',
        label: 'Switch camera',
        icon: Sparkles,
        enabled: canCamera && media.camera,
        run: () => send({ type: 'camera:switch' }),
        active: false,
      },
      {
        key: 'mute',
        label: media.muted ? 'Unmute mic' : 'Mute mic',
        icon: media.muted ? MicOff : Mic,
        enabled: canMic,
        run: () => send(media.muted ? { type: 'mic:on' } : { type: 'mic:off' }),
        active: media.muted,
      },
      {
        key: 'ring',
        label: 'Ring device',
        icon: BellRing,
        enabled: canControl,
        run: () => send({ type: 'ring' }),
        active: false,
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [canScreen, canCamera, canMic, canControl, media, status],
  );

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between">
        <SectionLabel icon={<Hand className="h-3.5 w-3.5 text-electric-400" />}>
          {role === 'controller' ? 'Remote actions' : 'Device actions'}
        </SectionLabel>
        <Badge tone={canControl ? 'violet' : 'idle'}>{canControl ? 'Allowed' : 'Limited'}</Badge>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-1.5">
        {actions.map((action) => (
          <button
            key={action.key}
            type="button"
            onClick={action.run}
            disabled={!action.enabled || status !== 'connected'}
            className={cx(
              'flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-[0.66rem] font-semibold transition',
              action.enabled
                ? action.active
                  ? 'border-mint/35 bg-mint/10 text-mint'
                  : 'border-line bg-white/[0.04] text-strong hover:border-electric/40 hover:bg-electric/10'
                : 'cursor-not-allowed border-line bg-white/[0.02] text-muted opacity-50',
            )}
          >
            <action.icon className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">{action.label}</span>
          </button>
        ))}
      </div>

      <div className="mt-3">
        <div className="text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-muted">Video quality</div>
        <div className="mt-1.5 grid grid-cols-4 gap-1">
          {(Object.keys(QUALITY_PRESETS) as Quality[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => {
                setQuality(preset);
                if (role === 'controller') runRemoteAction({ type: 'quality:set', quality: preset });
              }}
              className={cx(
                'rounded-md border px-1 py-1.5 text-[0.6rem] font-semibold transition',
                quality === preset ? 'border-electric/45 bg-electric/15 text-strong' : 'border-line bg-white/[0.03] text-muted hover:text-strong',
              )}
            >
              {QUALITY_PRESETS[preset].label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-3 flex gap-1.5">
        <input
          value={message}
          onChange={(event) => setMessage(event.target.value.slice(0, 90))}
          placeholder="Send a short message…"
          className="min-w-0 flex-1 rounded-lg border border-line bg-white/[0.04] px-2.5 py-1.5 text-[0.68rem] text-strong outline-none focus:border-electric/50"
        />
        <button
          type="button"
          disabled={!message.trim() || !canControl || status !== 'connected'}
          onClick={() => {
            runRemoteAction({ type: 'notify', message: message.trim() });
            showNotice('Message sent to the other device', 'info');
            setMessage('');
          }}
          className="btn btn-ghost px-2.5 py-1.5 text-[0.66rem]"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>

      <p className="mt-2 text-[0.6rem] leading-relaxed text-muted">
        These are browser-level actions only. Full OS-level control needs a native companion app with accessibility
        permissions — a website cannot drive another phone's system UI.
      </p>
    </GlassCard>
  );
}

function HostPrompt() {
  const { hostPrompt, respondHostPrompt } = useConnect();
  if (!hostPrompt) return null;
  const label =
    hostPrompt.command.type === 'ring'
      ? 'ring your device'
      : hostPrompt.command.type === 'notify'
        ? `send a message: “${'message' in hostPrompt.command ? hostPrompt.command.message : ''}”`
        : hostPrompt.command.type === 'quality:set'
          ? `switch video quality to ${'quality' in hostPrompt.command ? hostPrompt.command.quality : ''}`
          : `run ${hostPrompt.command.type.replace(':', ' ')}`;

  return (
    <Modal open title="Remote action request" subtitle="Nothing happens until you approve it." maxWidth="max-w-md">
      <div className="rounded-xl border border-violet/30 bg-violet/[0.08] px-3 py-3 text-xs text-strong">
        <span className="font-semibold">{hostPrompt.from}</span> wants to {label}.
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => respondHostPrompt(false)} className="btn btn-ghost py-2 text-xs">
          Deny
        </button>
        <button type="button" onClick={() => respondHostPrompt(true)} className="btn btn-primary py-2 text-xs">
          Allow
        </button>
      </div>
    </Modal>
  );
}

export function Dashboard() {
  const { permissions, stats, quality, role, media, peerDevice, sessionStartedAt, transfers } = useConnect();
  const [tab, setTab] = useState<TabKey>('live');
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const grade = useMemo(() => {
    if (!stats.available) return { label: 'Measuring', tone: 'info' as const };
    if (stats.rttMs !== null && stats.rttMs < 90 && stats.packetsLost < 3) return { label: 'Excellent', tone: 'live' as const };
    if (stats.rttMs !== null && stats.rttMs < 200) return { label: 'Good', tone: 'info' as const };
    if (stats.rttMs !== null && stats.rttMs < 400) return { label: 'Fair', tone: 'warn' as const };
    return { label: 'Poor', tone: 'rose' as const };
  }, [stats]);

  return (
    <div className="space-y-3">
      <ConnectionBar />

      <div className="grid gap-3 lg:grid-cols-[1.55fr_1fr]">
        <div className="space-y-3">
          <div className="scroll-thin -mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
            {TABS.map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cx(
                  'relative flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-2 text-[0.7rem] font-semibold transition',
                  tab === item.key
                    ? 'border-electric/40 bg-gradient-to-r from-electric/20 to-violet/20 text-strong'
                    : 'border-line bg-white/[0.02] text-muted hover:text-strong',
                )}
              >
                <item.icon className="h-3.5 w-3.5" />
                {item.label}
                {item.key === 'files' && transfers.length > 0 && (
                  <span className="rounded-full bg-electric/25 px-1.5 text-[0.55rem] text-strong">{transfers.length}</span>
                )}
              </button>
            ))}
          </div>

          <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
            {tab === 'live' && (
              <div className="space-y-3">
                <ScreenPanel />
                <div className="grid gap-3 sm:grid-cols-2">
                  <CameraPanel />
                  <AudioCard />
                </div>
              </div>
            )}
            {tab === 'media' && (
              <div className="space-y-3">
                <CameraPanel />
                <ScreenPanel />
              </div>
            )}
            {tab === 'files' && <FilesPanel />}
            {tab === 'device' && <DevicePanel />}
            {tab === 'diagnostics' && <DiagnosticsPanel />}
            {tab === 'history' && <HistoryPanel />}
          </motion.div>
        </div>

        <div className="space-y-3">
          <GlassCard className="p-4">
            <div className="flex items-center justify-between">
              <SectionLabel icon={<Gauge className="h-3.5 w-3.5 text-mint" />}>Connection quality</SectionLabel>
              <Badge tone={grade.tone} dot>
                {grade.label}
              </Badge>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2">
              <Stat label="Latency" value={stats.rttMs !== null ? `${stats.rttMs} ms` : '—'} icon={<Timer className="h-3 w-3" />} />
              <Stat label="Bitrate" value={stats.bitrateBps ? `${Math.round(stats.bitrateBps / 1000)} kbps` : '—'} icon={<Wifi className="h-3 w-3" />} />
              <Stat label="Frame rate" value={stats.fps ? `${stats.fps} fps` : '—'} icon={<Zap className="h-3 w-3" />} />
              <Stat label="Path" value={stats.transport === 'relay' ? 'Relay' : stats.transport === 'direct' ? 'Direct' : '—'} />
            </div>

            <div className="mt-2 flex items-center gap-1.5 rounded-lg border border-line bg-white/[0.03] px-2.5 py-1.5 text-[0.62rem] text-muted">
              <ShieldCheck className="h-3 w-3 text-mint" />
              DTLS-SRTP encrypted · {QUALITY_PRESETS[quality].detail}
            </div>
          </GlassCard>

          <RemoteActions />
          <PermissionsPanel />

          <GlassCard className="p-4">
            <SectionLabel icon={<Volume2 className="h-3.5 w-3.5 text-violet-400" />}>Session snapshot</SectionLabel>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Stat label="Peer" value={peerDevice?.name ?? '—'} />
              <Stat label="Mode" value={role ?? '—'} />
              <Stat label="Screen" value={media.screen ? 'On' : 'Off'} />
              <Stat label="Camera" value={media.camera ? 'On' : 'Off'} />
            </div>
            <div className="mt-2 flex flex-wrap gap-1">
              {PERMISSION_LIST.filter((permission) => permissions.includes(permission.key)).map((permission) => (
                <span key={permission.key} className="rounded-full border border-mint/25 bg-mint/10 px-2 py-0.5 text-[0.58rem] font-medium text-mint">
                  {permission.label}
                </span>
              ))}
            </div>
            <div className="mt-2 text-[0.6rem] text-muted">
              Started {sessionStartedAt ? new Date(sessionStartedAt).toLocaleTimeString() : '—'} · now{' '}
              {new Date(now).toLocaleTimeString()}
            </div>
          </GlassCard>
        </div>
      </div>

      <HostPrompt />
    </div>
  );
}
