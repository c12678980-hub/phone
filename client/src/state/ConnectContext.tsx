import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { io, type Socket } from 'socket.io-client';
import { PeerLink, type FileOffer, type PeerStatus } from '../lib/peer';
import { getAppConfig, cloudSaveHistory, cloudLoadHistory } from '../lib/cloud';
import { collectDeviceInfo, readBattery, formatBytes, formatDuration, uid } from '../lib/device';
import {
  addHistory,
  clearHistory,
  getNickname,
  getPreferredPermissions,
  loadHistory,
  loadTrusted,
  mergeHistory,
  revokeTrusted,
  setNickname as persistNickname,
  trustDevice,
} from '../lib/storage';
import { playChime, playRing, vibrate } from '../lib/sound';
import { QUALITY_PRESETS } from '../lib/types';
import type {
  ApprovedSession,
  DeviceInfo,
  HistoryEntry,
  IncomingRequest,
  LogEntry,
  MediaState,
  Notice,
  NoticeLevel,
  PairingInfo,
  PeerDevice,
  PeerStats,
  PermissionKey,
  Phase,
  Quality,
  RemoteCommand,
  Role,
  TransferItem,
  TrustedDevice,
} from '../lib/types';

export const SESSION_LIMIT_MS = 60 * 60 * 1000;

const EMPTY_MEDIA: MediaState = {
  screen: false,
  camera: false,
  microphone: false,
  muted: true,
  facing: 'user',
  screenWidth: null,
  screenHeight: null,
};

const EMPTY_STATS: PeerStats = {
  rttMs: null,
  bitrateBps: null,
  fps: null,
  packetsLost: 0,
  jitterMs: null,
  width: null,
  height: null,
  transport: 'unknown',
  available: false,
};

interface SessionState {
  id: string;
  role: Role;
  resumeKey: string;
  startedAt: number;
}

interface SocketAck {
  ok?: boolean;
  error?: string;
  message?: string;
  [key: string]: unknown;
}

export interface ConnectApi {
  phase: Phase;
  role: Role | null;
  pairing: PairingInfo | null;
  request: IncomingRequest | null;
  pendingInfo: { hostName: string; expiresAt: number } | null;
  peerDevice: PeerDevice | null;
  permissions: PermissionKey[];
  media: MediaState;
  status: PeerStatus;
  stats: PeerStats;
  quality: Quality;
  remoteScreen: MediaStream | null;
  remoteCamera: MediaStream | null;
  transfers: TransferItem[];
  history: HistoryEntry[];
  trusted: TrustedDevice[];
  logs: LogEntry[];
  notice: Notice | null;
  error: string | null;
  endReason: string;
  connected: boolean;
  turnAvailable: boolean;
  signalingLatency: number | null;
  cloudEnabled: boolean;
  sessionStartedAt: number | null;
  sessionDeadline: number | null;
  deviceInfo: DeviceInfo;
  nickname: string;
  hostPrompt: { command: RemoteCommand; from: string } | null;
  maxFileBytes: number;
  pairingTtlSeconds: number;

  startHosting: () => Promise<void>;
  regenerate: () => void;
  cancelHosting: () => void;
  join: (payload: { token?: string; code?: string; permissions?: PermissionKey[] }) => Promise<void>;
  approve: (requestId: string, permissions: PermissionKey[], remember: boolean) => void;
  reject: (requestId: string) => void;
  disconnect: (reason?: string) => void;
  reset: () => void;

  startScreenShare: () => Promise<void>;
  stopScreenShare: () => void;
  startCamera: (facing?: 'user' | 'environment') => Promise<void>;
  stopCamera: () => void;
  switchCamera: () => Promise<void>;
  startMicrophone: () => Promise<void>;
  stopMicrophone: () => void;
  setMuted: (muted: boolean) => void;
  setQuality: (quality: Quality) => void;

  sendFile: (files: FileList | File[]) => void;
  acceptTransfer: (id: string) => void;
  rejectTransfer: (id: string) => void;
  cancelTransfer: (id: string) => void;
  clearTransfers: () => void;

  runRemoteAction: (command: RemoteCommand) => void;
  respondHostPrompt: (accept: boolean) => void;
  revokePermission: (key: PermissionKey) => void;
  extendSession: () => void;
  measureDiagnostics: () => Promise<string[]>;

  updateNickname: (name: string) => void;
  forgetDevice: (deviceId: string) => void;
  clearHistory: () => void;
  refreshCloudHistory: () => Promise<void>;
  dismissNotice: () => void;
  log: (level: LogEntry['level'], text: string) => void;
  showNotice: (message: string, level?: NoticeLevel) => void;
}

const ConnectContext = createContext<ConnectApi | null>(null);

function emptyDevice(): DeviceInfo {
  return collectDeviceInfo();
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof DOMException) {
    if (error.name === 'NotAllowedError') return 'Permission denied — the browser or operating system blocked this request.';
    if (error.name === 'NotFoundError') return 'No matching camera, microphone or screen was found on this device.';
    if (error.name === 'NotReadableError') return 'The device is already in use by another app.';
    if (error.name === 'AbortError') return 'The capture request was cancelled.';
    if (error.name === 'OverconstrainedError') return 'The requested media settings are not supported here.';
    return error.message || fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

export function ConnectProvider({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>('idle');
  const [role, setRole] = useState<Role | null>(null);
  const [pairing, setPairing] = useState<PairingInfo | null>(null);
  const [request, setRequest] = useState<IncomingRequest | null>(null);
  const [pendingInfo, setPendingInfo] = useState<{ hostName: string; expiresAt: number } | null>(null);
  const [peerDevice, setPeerDevice] = useState<PeerDevice | null>(null);
  const [permissions, setPermissions] = useState<PermissionKey[]>([]);
  const [media, setMedia] = useState<MediaState>(EMPTY_MEDIA);
  const [status, setStatus] = useState<PeerStatus>('idle');
  const [stats, setStats] = useState<PeerStats>(EMPTY_STATS);
  const [quality, setQualityState] = useState<Quality>('medium');
  const [remoteScreen, setRemoteScreen] = useState<MediaStream | null>(null);
  const [remoteCamera, setRemoteCamera] = useState<MediaStream | null>(null);
  const [transfers, setTransfers] = useState<TransferItem[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>(() => loadHistory());
  const [trusted, setTrusted] = useState<TrustedDevice[]>(() => loadTrusted());
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [endReason, setEndReason] = useState('');
  const [connected, setConnected] = useState(false);
  const [turnAvailable, setTurnAvailable] = useState(false);
  const [signalingLatency, setSignalingLatency] = useState<number | null>(null);
  const [cloudEnabled, setCloudEnabled] = useState(false);
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null);
  const [sessionDeadline, setSessionDeadline] = useState<number | null>(null);
  const [deviceInfo, setDeviceInfo] = useState<DeviceInfo>(() => emptyDevice());
  const [nickname, setNicknameState] = useState<string>(() => getNickname());
  const [hostPrompt, setHostPrompt] = useState<{ command: RemoteCommand; from: string } | null>(null);
  const [maxFileBytes, setMaxFileBytes] = useState(300 * 1024 * 1024);
  const [pairingTtlSeconds, setPairingTtlSeconds] = useState(300);

  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<PeerLink | null>(null);
  const sessionRef = useRef<SessionState | null>(null);
  const permissionsRef = useRef<PermissionKey[]>([]);
  const roleRef = useRef<Role | null>(null);
  const qualityRef = useRef<Quality>('medium');
  const mediaRef = useRef<MediaState>(EMPTY_MEDIA);
  const pairingRef = useRef<PairingInfo | null>(null);
  const requestRef = useRef<IncomingRequest | null>(null);
  const peerDeviceRef = useRef<PeerDevice | null>(null);
  const nicknameRef = useRef<string>(nickname);
  const iceRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const statsRef = useRef<PeerStats>(EMPTY_STATS);
  const cloudRef = useRef(false);
  const maxFileRef = useRef(maxFileBytes);
  const speedRef = useRef(new Map<string, { bytes: number; at: number; speed: number }>());
  const phaseRef = useRef<Phase>('idle');

  phaseRef.current = phase;
  maxFileRef.current = maxFileBytes;
  nicknameRef.current = nickname;

  /* ───────────────────── helpers (hoisted) ───────────────────── */

  function log(level: LogEntry['level'], text: string) {
    setLogs((prev) => [{ id: uid(), at: Date.now(), level, text }, ...prev].slice(0, 80));
  }

  function showNotice(message: string, level: NoticeLevel = 'info') {
    setNotice({ message, level, at: Date.now() });
  }

  function applyPermissions(next: PermissionKey[]) {
    permissionsRef.current = next;
    setPermissions(next);
  }

  function updateTransfer(id: string, patch: Partial<TransferItem>) {
    setTransfers((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  }

  function handleFileOffer(offer: FileOffer) {
    if (offer.direction === 'in') {
      peerRef.current?.registerIncoming({ id: offer.id, name: offer.name, size: offer.size, type: offer.type });
      playChime();
      showNotice(`Incoming file: ${offer.name}`, 'info');
      log('info', `Transfer offered: ${offer.name} (${formatBytes(offer.size)})`);
    } else {
      log('info', `Sending ${offer.name} (${formatBytes(offer.size)})`);
    }
    setTransfers((prev) => {
      if (prev.some((row) => row.id === offer.id)) return prev;
      return [
        {
          id: offer.id,
          name: offer.name,
          size: offer.size,
          mime: offer.type,
          direction: offer.direction,
          status: offer.direction === 'in' ? 'awaiting' : 'sending',
          progress: 0,
          speedBps: null,
          at: Date.now(),
        },
        ...prev,
      ];
    });
  }

  function handleFileProgress(id: string, sent: number, total: number) {
    const now = Date.now();
    const prev = speedRef.current.get(id);
    let speed = prev?.speed ?? 0;
    if (prev && now > prev.at) {
      const deltaBytes = sent - prev.bytes;
      const deltaTime = (now - prev.at) / 1000;
      if (deltaBytes >= 0 && deltaTime > 0.2) {
        const instant = deltaBytes / deltaTime;
        speed = prev.speed ? prev.speed * 0.6 + instant * 0.4 : instant;
        speedRef.current.set(id, { bytes: sent, at: now, speed });
      }
    } else {
      speedRef.current.set(id, { bytes: sent, at: now, speed });
    }
    setTransfers((prevRows) =>
      prevRows.map((row) =>
        row.id === id
          ? {
              ...row,
              progress: total > 0 ? Math.min(100, Math.round((sent / total) * 100)) : 0,
              speedBps: speed || null,
              status: row.direction === 'in' ? 'receiving' : 'sending',
            }
          : row,
      ),
    );
  }

  function handleFileComplete(id: string, blob: Blob, meta: { name: string; size: number; type: string }) {
    speedRef.current.delete(id);
    const url = URL.createObjectURL(blob);
    setTransfers((prevRows) =>
      prevRows.map((row) =>
        row.id === id
          ? { ...row, status: 'complete', progress: 100, speedBps: null, url, name: meta.name, size: meta.size, mime: meta.type }
          : row,
      ),
    );
    log('success', `Transfer complete: ${meta.name}`);
    playChime();
  }

  function handleRemoteCommand(command: RemoteCommand) {
    if (command.type === 'notify') {
      showNotice(`Message from the other device: ${command.message}`, 'info');
      playChime();
      vibrate(120);
      return;
    }
    if (command.type === 'ring') {
      playRing();
      vibrate([240, 120, 240]);
      showNotice('The other device is ringing this device.', 'info');
      return;
    }
    if (roleRef.current !== 'host') return;
    switch (command.type) {
      case 'camera:stop':
        peerRef.current?.stopCamera();
        break;
      case 'screen:stop':
        peerRef.current?.stopScreen();
        break;
      case 'mic:off':
        peerRef.current?.setMuted(true);
        break;
      case 'mic:on':
        peerRef.current?.setMuted(false);
        break;
      case 'camera:switch':
        void switchCamera();
        break;
      case 'quality:set':
        setQualityState(command.quality);
        qualityRef.current = command.quality;
        void peerRef.current?.applyScreenPreset(QUALITY_PRESETS[command.quality]);
        break;
      case 'screen:start':
      case 'camera:start':
        setHostPrompt({ command, from: peerDeviceRef.current?.name ?? 'The controller' });
        break;
      default:
        break;
    }
  }

  function ensurePeer(roleToUse: Role): PeerLink {
    if (peerRef.current) return peerRef.current;
    const peer = new PeerLink(
      iceRef.current,
      {
        onSignalOut: (message) => {
          const session = sessionRef.current;
          if (!session) return;
          socketRef.current?.emit('relay', { sessionId: session.id, message });
        },
        onRemoteStream: (kind, stream) => {
          if (kind === 'screen') setRemoteScreen(stream);
          else setRemoteCamera(stream);
        },
        onMediaState: (next) => {
          mediaRef.current = next;
          setMedia(next);
        },
        onStats: (next) => {
          statsRef.current = next;
          setStats(next);
        },
        onStatus: (next) => {
          setStatus(next);
          if (next === 'failed') {
            log('error', 'Peer connection failed — this network may require a TURN relay.');
          }
        },
        onFileOffer: handleFileOffer,
        onFileProgress: handleFileProgress,
        onFileComplete: handleFileComplete,
        onFileFailed: (id, message) => {
          updateTransfer(id, { status: 'failed', error: message });
          log('error', `Transfer failed: ${message}`);
        },
        onFileCancelled: (id) => updateTransfer(id, { status: 'cancelled' }),
        onRemoteCommand: handleRemoteCommand,
        onNotice: (message, level) => showNotice(message, level ?? 'info'),
      },
      roleToUse === 'host',
    );
    peerRef.current = peer;
    if (roleToUse === 'host') {
      void peer.start().catch((err: unknown) => {
        log('error', errorMessage(err, 'Could not open the peer connection'));
      });
    }
    return peer;
  }

  function handleApproved(payload: ApprovedSession) {
    sessionRef.current = {
      id: payload.sessionId,
      role: payload.role,
      resumeKey: payload.resumeKey,
      startedAt: Date.now(),
    };
    roleRef.current = payload.role;
    setRole(payload.role);
    peerDeviceRef.current = payload.peer;
    setPeerDevice(payload.peer);
    applyPermissions(payload.permissions);
    setRequest(null);
    requestRef.current = null;
    setError(null);
    setEndReason('');
    setPhase('connected');
    setSessionStartedAt(Date.now());
    setSessionDeadline(Date.now() + SESSION_LIMIT_MS);
    if (Array.isArray(payload.iceServers) && payload.iceServers.length) iceRef.current = payload.iceServers;
    playChime();
    log('success', `Secure channel approved · ${payload.permissions.length} permission(s)`);
    ensurePeer(payload.role);
  }

  function finalize(reason: string) {
    const session = sessionRef.current;
    const device = peerDeviceRef.current;
    const transport = statsRef.current.transport;
    const activePermissions = permissionsRef.current;
    peerRef.current?.destroy();
    peerRef.current = null;
    sessionRef.current = null;
    setRemoteScreen(null);
    setRemoteCamera(null);
    mediaRef.current = EMPTY_MEDIA;
    setMedia(EMPTY_MEDIA);
    setHostPrompt(null);
    setRequest(null);
    requestRef.current = null;
    setStatus('closed');
    setPhase('ended');
    setEndReason(reason);
    setTransfers((prev) =>
      prev.map((row) =>
        row.status === 'sending' || row.status === 'receiving' || row.status === 'awaiting'
          ? { ...row, status: 'cancelled' }
          : row,
      ),
    );
    if (session && device) {
      const endedAt = Date.now();
      const entry: HistoryEntry = {
        id: uid(),
        peerName: device.name,
        peerType: device.info.type ?? 'unknown',
        role: session.role,
        permissions: activePermissions,
        startedAt: session.startedAt,
        endedAt,
        durationSeconds: Math.max(0, Math.round((endedAt - session.startedAt) / 1000)),
        transport,
      };
      setHistory(addHistory(entry));
      if (cloudRef.current) {
        void cloudSaveHistory(entry).then((saved) => {
          if (!saved) return;
          setHistory((prev) => prev.map((row) => (row.id === entry.id ? { ...row, cloud: true } : row)));
        });
      }
      log('info', `Session ended · ${reason.replace(/_/g, ' ')} · ${formatDuration(entry.durationSeconds)}`);
    }
  }

  /** A deep link or QR scan can arrive before the signaling socket finishes connecting. */
  /**
   * A deep link or QR scan can arrive before the signaling socket even exists.
   * Poll until it is connected (or the deadline passes) instead of dropping the request.
   */
  function waitForSignaling(timeoutMs = 8000): Promise<boolean> {
    const deadline = Date.now() + timeoutMs;
    return new Promise((resolve) => {
      const tick = () => {
        const socket = socketRef.current;
        if (socket?.connected) {
          resolve(true);
          return;
        }
        if (Date.now() >= deadline) {
          resolve(false);
          return;
        }
        window.setTimeout(tick, 150);
      };
      tick();
    });
  }

  async function deviceSnapshot(): Promise<DeviceInfo> {
    const info = collectDeviceInfo();
    const battery = await readBattery();
    return { ...info, batteryLevel: battery ? Math.round(battery.level * 100) : null };
  }

  async function startHosting() {
    if (!(await waitForSignaling())) {
      showNotice('Signaling server is still connecting — try again in a moment.', 'warn');
      setPhase('error');
      setError('Could not reach the signaling server. Check your connection and try again.');
      return;
    }
    const socket = socketRef.current;
    if (!socket) return;
    setPhase('creating');
    setError(null);
    setEndReason('');
    const info = await deviceSnapshot();
    setDeviceInfo(info);
    socket.emit(
      'session:create',
      { deviceName: nicknameRef.current || info.name, deviceInfo: info, deviceId: info.id },
      (res: SocketAck) => {
        if (!res?.ok) {
          setPhase('error');
          setError(String(res?.message ?? 'Could not create a pairing session.'));
          return;
        }
        const session = res.session as PairingInfo & { expiresAt: number };
        roleRef.current = 'host';
        setRole('host');
        const next: PairingInfo = { ...session, hostName: nicknameRef.current || info.name };
        pairingRef.current = next;
        setPairing(next);
        if (Array.isArray(res.iceServers)) iceRef.current = res.iceServers as RTCIceServer[];
        setPhase('waiting');
        log('info', 'Pairing session created · single-use code valid for 5 minutes');
      },
    );
  }

  function regenerate() {
    const socket = socketRef.current;
    const current = pairingRef.current;
    if (!socket || !current) {
      void startHosting();
      return;
    }
    socket.emit('session:regenerate', { sessionId: current.sessionId }, (res: SocketAck) => {
      if (!res?.ok) {
        showNotice(String(res?.message ?? 'Could not refresh the pairing code.'), 'warn');
        return;
      }
      const next = { ...current, ...(res.session as Partial<PairingInfo>) };
      pairingRef.current = next;
      setPairing(next);
      setPhase('waiting');
      log('info', 'Pairing code regenerated');
    });
  }

  function cancelHosting() {
    const socket = socketRef.current;
    const current = pairingRef.current;
    if (socket && current) socket.emit('session:cancel', { sessionId: current.sessionId });
    pairingRef.current = null;
    setPairing(null);
    setRequest(null);
    requestRef.current = null;
    setPhase('idle');
    setRole(null);
    roleRef.current = null;
  }

  async function join(payload: { token?: string; code?: string; permissions?: PermissionKey[] }) {
    // A deep link can mount the join panel before the provider effect has created
    // the socket, so wait for the socket itself rather than only for `connected`.
    if (!(await waitForSignaling())) {
      showNotice('Signaling server is still connecting — try again in a moment.', 'warn');
      setPhase('error');
      setError('Could not reach the signaling server. Check your connection and try again.');
      return;
    }
    const socket = socketRef.current;
    if (!socket) return;
    setPhase('joining');
    setError(null);
    setEndReason('');
    const info = await deviceSnapshot();
    setDeviceInfo(info);
    socket.emit(
      'session:join',
      {
        token: payload.token,
        code: payload.code,
        permissions: payload.permissions ?? permissionsRef.current,
        deviceName: nicknameRef.current || info.name,
        deviceInfo: info,
        deviceId: info.id,
      },
      (res: SocketAck) => {
        if (!res?.ok) {
          setPhase('error');
          setError(String(res?.message ?? 'Could not join that pairing session.'));
          return;
        }
        if (Array.isArray(res.iceServers)) iceRef.current = res.iceServers as RTCIceServer[];
        const host = res.host as PeerDevice | undefined;
        if (host) {
          peerDeviceRef.current = host;
          setPeerDevice(host);
        }
        setPendingInfo({ hostName: host?.name ?? 'Host device', expiresAt: Number(res.expiresAt ?? Date.now() + 300_000) });
        setPhase('pending');
        log('info', `Connection request sent to ${host?.name ?? 'host'}`);
      },
    );
  }

  function approve(requestId: string, granted: PermissionKey[], remember: boolean) {
    const socket = socketRef.current;
    const current = pairingRef.current;
    const incoming = requestRef.current;
    if (!socket || !current) return;
    socket.emit(
      'session:respond',
      { sessionId: current.sessionId, requestId, approve: true, permissions: granted },
      (res: SocketAck) => {
        if (!res?.ok) {
          showNotice(String(res?.message ?? 'Could not approve the request.'), 'error');
          return;
        }
        if (remember && incoming) {
          setTrusted(
            trustDevice({
              deviceId: incoming.guest.deviceId,
              name: incoming.guest.name,
              type: String(incoming.guest.info.type ?? 'unknown'),
              permissions: granted,
            }),
          );
          log('info', `${incoming.guest.name} saved to authorized devices`);
        }
        setRequest(null);
        requestRef.current = null;
      },
    );
  }

  function reject(requestId: string) {
    const socket = socketRef.current;
    const current = pairingRef.current;
    if (!socket || !current) return;
    socket.emit('session:respond', { sessionId: current.sessionId, requestId, approve: false }, () => {
      setRequest(null);
      requestRef.current = null;
      setPhase('waiting');
      log('warn', 'Connection request rejected');
    });
  }

  function disconnect(reason = 'user') {
    const socket = socketRef.current;
    const session = sessionRef.current;
    if (socket && session) socket.emit('session:end', { sessionId: session.id, reason });
    finalize(reason);
  }

  function reset() {
    peerRef.current?.destroy();
    peerRef.current = null;
    sessionRef.current = null;
    pairingRef.current = null;
    requestRef.current = null;
    peerDeviceRef.current = null;
    setPairing(null);
    setRequest(null);
    setPeerDevice(null);
    setPendingInfo(null);
    applyPermissions([]);
    setMedia(EMPTY_MEDIA);
    mediaRef.current = EMPTY_MEDIA;
    setStats(EMPTY_STATS);
    statsRef.current = EMPTY_STATS;
    setRemoteScreen(null);
    setRemoteCamera(null);
    setStatus('idle');
    setPhase('idle');
    setRole(null);
    roleRef.current = null;
    setError(null);
    setEndReason('');
    setSessionStartedAt(null);
    setSessionDeadline(null);
    setHostPrompt(null);
    for (const row of transfers) if (row.url) URL.revokeObjectURL(row.url);
    setTransfers([]);
    speedRef.current.clear();
  }

  async function startScreenShare() {
    const peer = peerRef.current;
    if (!peer) return;
    if (!permissionsRef.current.includes('screen')) {
      showNotice('Screen sharing was not approved for this session.', 'warn');
      return;
    }
    try {
      await peer.startScreen(QUALITY_PRESETS[qualityRef.current]);
      log('success', 'Screen sharing started');
    } catch (err) {
      showNotice(errorMessage(err, 'Screen sharing was cancelled or blocked.'), 'error');
    }
  }

  function stopScreenShare() {
    peerRef.current?.stopScreen();
    log('info', 'Screen sharing stopped');
  }

  async function startCamera(facing: 'user' | 'environment' = mediaRef.current.facing) {
    const peer = peerRef.current;
    if (!peer) return;
    if (!permissionsRef.current.includes('camera')) {
      showNotice('Camera access was not approved for this session.', 'warn');
      return;
    }
    try {
      await peer.startCamera(facing);
      log('success', 'Camera stream started');
    } catch (err) {
      showNotice(errorMessage(err, 'Camera access was blocked.'), 'error');
    }
  }

  function stopCamera() {
    peerRef.current?.stopCamera();
    log('info', 'Camera stopped');
  }

  async function switchCamera() {
    const next = mediaRef.current.facing === 'user' ? 'environment' : 'user';
    const peer = peerRef.current;
    if (!peer) return;
    try {
      await peer.startCamera(next);
      log('info', `Switched to the ${next === 'user' ? 'front' : 'rear'} camera`);
    } catch (err) {
      showNotice(errorMessage(err, 'Could not switch camera on this device.'), 'warn');
    }
  }

  async function startMicrophone() {
    const peer = peerRef.current;
    if (!peer) return;
    if (!permissionsRef.current.includes('microphone')) {
      showNotice('Microphone access was not approved for this session.', 'warn');
      return;
    }
    try {
      await peer.startMicrophone();
      log('success', 'Microphone live');
    } catch (err) {
      showNotice(errorMessage(err, 'Microphone access was blocked.'), 'error');
    }
  }

  function stopMicrophone() {
    peerRef.current?.stopMicrophone();
    log('info', 'Microphone stopped');
  }

  function setMuted(muted: boolean) {
    peerRef.current?.setMuted(muted);
    log('info', muted ? 'Microphone muted' : 'Microphone unmuted');
  }

  function setQuality(next: Quality) {
    setQualityState(next);
    qualityRef.current = next;
    if (roleRef.current === 'host') {
      void peerRef.current?.applyScreenPreset(QUALITY_PRESETS[next]);
    } else if (peerRef.current && permissionsRef.current.includes('remoteControl')) {
      peerRef.current.sendCommand({ type: 'quality:set', quality: next });
    }
    log('info', `Stream quality set to ${next}`);
  }

  function sendFile(files: FileList | File[]) {
    const peer = peerRef.current;
    if (!peer) {
      showNotice('Connect a device before sending files.', 'warn');
      return;
    }
    if (!permissionsRef.current.includes('files')) {
      showNotice('File transfer was not approved for this session.', 'warn');
      return;
    }
    for (const file of Array.from(files)) {
      if (file.size > maxFileRef.current) {
        showNotice(`${file.name} is larger than the ${formatBytes(maxFileRef.current)} limit.`, 'warn');
        continue;
      }
      const id = peer.offerFile(file);
      if (!id) showNotice('The data channel is not ready yet — try again in a moment.', 'warn');
    }
  }

  function acceptTransfer(id: string) {
    peerRef.current?.acceptFile(id);
    updateTransfer(id, { status: 'receiving' });
  }

  function rejectTransfer(id: string) {
    peerRef.current?.rejectFile(id);
    updateTransfer(id, { status: 'rejected' });
  }

  function cancelTransfer(id: string) {
    peerRef.current?.cancelFile(id);
    updateTransfer(id, { status: 'cancelled' });
  }

  function clearTransfers() {
    for (const row of transfers) if (row.url) URL.revokeObjectURL(row.url);
    setTransfers([]);
    speedRef.current.clear();
  }

  function runRemoteAction(command: RemoteCommand) {
    const peer = peerRef.current;
    if (!peer) return;
    if (!permissionsRef.current.includes('remoteControl')) {
      showNotice('Remote actions were not approved for this session.', 'warn');
      return;
    }
    peer.sendCommand(command);
    log('info', `Remote action sent: ${command.type}`);
  }

  function respondHostPrompt(accept: boolean) {
    const prompt = hostPrompt;
    setHostPrompt(null);
    if (!prompt) return;
    if (!accept) {
      showNotice('Remote start request declined.', 'warn');
      return;
    }
    if (prompt.command.type === 'screen:start') void startScreenShare();
    if (prompt.command.type === 'camera:start') void startCamera(prompt.command.facing ?? 'environment');
  }

  function revokePermission(key: PermissionKey) {
    const next = permissionsRef.current.filter((entry) => entry !== key);
    applyPermissions(next);
    const session = sessionRef.current;
    if (session) {
      socketRef.current?.emit('session:permissions', { sessionId: session.id, permissions: next });
    }
    if (roleRef.current === 'host') {
      if (key === 'screen') peerRef.current?.stopScreen();
      if (key === 'camera') peerRef.current?.stopCamera();
      if (key === 'microphone') peerRef.current?.stopMicrophone();
    }
    log('warn', `Permission revoked: ${key}`);
  }

  function extendSession() {
    setSessionDeadline(Date.now() + SESSION_LIMIT_MS);
    log('info', 'Session time limit extended by 60 minutes');
  }

  async function measureDiagnostics(): Promise<string[]> {
    const lines: string[] = [];
    const socket = socketRef.current;
    if (socket?.connected) {
      const sent = Date.now();
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, 3000);
        socket.emit('latency:ping', sent, (res: { sentAt: number }) => {
          clearTimeout(timer);
          setSignalingLatency(Date.now() - (res?.sentAt ?? sent));
          resolve();
        });
      });
      lines.push(`Signaling round trip: ${signalingLatency ?? '—'} ms`);
    } else {
      lines.push('Signaling socket: disconnected');
    }
    const peer = peerRef.current;
    if (!peer) {
      lines.push('Peer connection: not established');
      return lines;
    }
    const snapshot = statsRef.current;
    lines.push(`Peer path: ${snapshot.transport === 'relay' ? 'TURN relay' : snapshot.transport === 'direct' ? 'direct P2P' : 'unknown'}`);
    lines.push(`Peer round trip: ${snapshot.rttMs ?? '—'} ms · jitter ${snapshot.jitterMs ?? '—'} ms`);
    lines.push(`Video: ${snapshot.width && snapshot.height ? `${snapshot.width}×${snapshot.height}` : 'no video'} @ ${snapshot.fps ?? '—'} fps`);
    lines.push(`Bitrate: ${snapshot.bitrateBps ? `${Math.round(snapshot.bitrateBps / 1000)} kbps` : '—'}`);
    lines.push(`Packets lost: ${snapshot.packetsLost}`);
    lines.push(`ICE candidates: ${snapshot.available ? 'collected' : 'none'}`);
    return lines;
  }

  function updateNickname(name: string) {
    persistNickname(name);
    setNicknameState(name);
    setDeviceInfo((prev) => ({ ...prev, name: name || prev.name }));
    log('info', 'Device nickname updated');
  }

  function forgetDevice(deviceId: string) {
    setTrusted(revokeTrusted(deviceId));
    log('warn', 'Authorized device removed');
  }

  function clearHistoryAction() {
    clearHistory();
    setHistory([]);
    log('info', 'Connection history cleared');
  }

  async function refreshCloudHistory() {
    if (!cloudRef.current) return;
    const rows = await cloudLoadHistory();
    if (rows && rows.length) setHistory(mergeHistory(rows));
  }

  function dismissNotice() {
    setNotice(null);
  }

  /* ───────────────────── effects ───────────────────── */

  useEffect(() => {
    let alive = true;
    void getAppConfig()
      .then((cfg) => {
        if (!alive) return;
        cloudRef.current = Boolean(cfg.supabase);
        setCloudEnabled(Boolean(cfg.supabase));
        setTurnAvailable(cfg.turn);
        setMaxFileBytes(cfg.maxFileBytes);
        if (cfg.supabase) void refreshCloudHistory();
      })
      .catch(() => {
        /* defaults stay in place */
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const socket = io({
      // Polling first: some HTTPS edges terminate the WebSocket upgrade with a 400,
      // so signaling must be able to connect over long-polling and upgrade when the
      // transport is available. Messages are tiny, so polling latency is negligible.
      transports: ['polling', 'websocket'],
      upgrade: true,
      rememberUpgrade: false,
      reconnectionDelay: 700,
      reconnectionDelayMax: 5000,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      setConnected(true);
      const session = sessionRef.current;
      if (!session) return;
      socket.emit(
        'session:resume',
        { sessionId: session.id, role: session.role, resumeKey: session.resumeKey },
        (res: SocketAck) => {
          if (!res?.ok) {
            showNotice('Could not resume the session — start a new pairing.', 'warn');
            finalize('resume_failed');
            return;
          }
          applyPermissions((res.permissions as PermissionKey[]) ?? []);
          if (Array.isArray(res.iceServers)) iceRef.current = res.iceServers as RTCIceServer[];
          if (res.peer) {
            peerDeviceRef.current = res.peer as PeerDevice;
            setPeerDevice(res.peer as PeerDevice);
          }
          setStatus('connected');
          showNotice('Reconnected to your peer.', 'success');
        },
      );
    });

    socket.on('disconnect', () => {
      setConnected(false);
      if (sessionRef.current) setStatus('reconnecting');
    });
    socket.on('connect_error', () => setConnected(false));

    socket.on('server:hello', (payload: { turn?: boolean; pairingTtlSeconds?: number }) => {
      if (payload?.turn) setTurnAvailable(true);
      if (payload?.pairingTtlSeconds) setPairingTtlSeconds(payload.pairingTtlSeconds);
    });

    socket.on('pair:request', (payload: IncomingRequest) => {
      requestRef.current = payload;
      setRequest(payload);
      setPhase('incoming');
      playChime();
      vibrate([120, 60, 120]);
      log('info', `Connection request from ${payload.guest.name}`);
    });

    socket.on('pair:approved', (payload: ApprovedSession) => {
      handleApproved(payload);
    });

    socket.on('pair:rejected', (payload: { message?: string }) => {
      setPendingInfo(null);
      setPhase('error');
      setError(payload?.message ?? 'The host declined this connection request.');
    });

    socket.on('pair:cancelled', () => {
      requestRef.current = null;
      setRequest(null);
      if (phaseRef.current === 'incoming') setPhase('waiting');
      showNotice('The other device left before pairing finished.', 'warn');
    });

    socket.on('session:expired', (payload: { message?: string }) => {
      pairingRef.current = null;
      setPairing(null);
      if (sessionRef.current) return;
      setPhase('waiting');
      showNotice(payload?.message ?? 'The pairing code expired.', 'warn');
    });

    socket.on('relay', (payload: { message: unknown }) => {
      void peerRef.current?.handleSignal(payload.message);
    });

    socket.on('permissions:update', (payload: { permissions: PermissionKey[] }) => {
      applyPermissions(payload.permissions ?? []);
      if (roleRef.current === 'host') {
        if (!payload.permissions.includes('screen')) peerRef.current?.stopScreen();
        if (!payload.permissions.includes('camera')) peerRef.current?.stopCamera();
        if (!payload.permissions.includes('microphone')) peerRef.current?.stopMicrophone();
      }
      showNotice('Permissions were updated by the other device.', 'warn');
    });

    socket.on('peer:reconnecting', () => {
      setStatus('reconnecting');
      showNotice('Connection interrupted — waiting for the other device to reconnect…', 'warn');
    });

    socket.on('peer:reconnected', () => {
      setStatus('connected');
      showNotice('The other device reconnected.', 'success');
    });

    socket.on('peer:left', (payload: { reason?: string }) => {
      const reason = payload?.reason ?? 'peer_left';
      const friendly =
        reason === 'controller_offline'
          ? 'The controller went offline.'
          : reason === 'host_offline'
            ? 'The host device went offline.'
            : reason === 'user'
              ? 'The other device ended the session.'
              : 'The session ended.';
      showNotice(friendly, 'warn');
      finalize(reason);
    });

    const ping = () => {
      const sent = Date.now();
      socket.emit('latency:ping', sent, (res: { sentAt: number }) => {
        setSignalingLatency(Math.max(0, Date.now() - (res?.sentAt ?? sent)));
      });
    };
    ping();
    const pingTimer = window.setInterval(ping, 15_000);

    return () => {
      window.clearInterval(pingTimer);
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    let alive = true;
    const refresh = async () => {
      const battery = await readBattery();
      if (!alive) return;
      setDeviceInfo((prev) => ({
        ...prev,
        batteryLevel: battery ? Math.round(battery.level * 100) : null,
        name: nicknameRef.current || prev.name,
      }));
    };
    void refresh();
    const timer = window.setInterval(refresh, 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 6000);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (phase !== 'connected' || !sessionDeadline) return;
    const timer = window.setInterval(() => {
      if (Date.now() > sessionDeadline) {
        showNotice('Session time limit reached — the connection was closed for safety.', 'warn');
        disconnect('timeout');
      }
    }, 10_000);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, sessionDeadline]);

  useEffect(() => {
    setTrusted(loadTrusted());
  }, [phase]);

  const api: ConnectApi = {
    phase,
    role,
    pairing,
    request,
    pendingInfo,
    peerDevice,
    permissions,
    media,
    status,
    stats,
    quality,
    remoteScreen,
    remoteCamera,
    transfers,
    history,
    trusted,
    logs,
    notice,
    error,
    endReason,
    connected,
    turnAvailable,
    signalingLatency,
    cloudEnabled,
    sessionStartedAt,
    sessionDeadline,
    deviceInfo,
    nickname,
    hostPrompt,
    maxFileBytes,
    pairingTtlSeconds,
    startHosting,
    regenerate,
    cancelHosting,
    join,
    approve,
    reject,
    disconnect,
    reset,
    startScreenShare,
    stopScreenShare,
    startCamera,
    stopCamera,
    switchCamera,
    startMicrophone,
    stopMicrophone,
    setMuted,
    setQuality,
    sendFile,
    acceptTransfer,
    rejectTransfer,
    cancelTransfer,
    clearTransfers,
    runRemoteAction,
    respondHostPrompt,
    revokePermission,
    extendSession,
    measureDiagnostics,
    updateNickname,
    forgetDevice,
    clearHistory: clearHistoryAction,
    refreshCloudHistory,
    dismissNotice,
    log,
    showNotice,
  };

  return <ConnectContext.Provider value={api}>{children}</ConnectContext.Provider>;
}

export function useConnect(): ConnectApi {
  const value = useContext(ConnectContext);
  if (!value) throw new Error('useConnect must be used inside ConnectProvider');
  return value;
}

export function permissionLabel(permissions: PermissionKey[], key: PermissionKey): boolean {
  return permissions.includes(key);
}

export function getPreferredPermissionsForForm(): PermissionKey[] {
  return getPreferredPermissions().filter((key): key is PermissionKey =>
    ['screen', 'camera', 'microphone', 'files', 'deviceInfo', 'remoteControl'].includes(key),
  );
}
