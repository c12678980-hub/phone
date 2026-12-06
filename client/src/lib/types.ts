export type Role = 'host' | 'controller';

export type PermissionKey = 'screen' | 'camera' | 'microphone' | 'files' | 'deviceInfo' | 'remoteControl';

export interface PermissionMeta {
  key: PermissionKey;
  label: string;
  description: string;
  risk: 'low' | 'medium' | 'high';
}

export const PERMISSION_LIST: PermissionMeta[] = [
  {
    key: 'screen',
    label: 'Screen sharing',
    description: 'Stream this device screen. A browser picker still asks what to share.',
    risk: 'high',
  },
  {
    key: 'camera',
    label: 'Camera',
    description: 'Open the camera for a live video feed. Front / rear switch allowed.',
    risk: 'high',
  },
  {
    key: 'microphone',
    label: 'Microphone',
    description: 'Live audio between both devices. Can be muted at any time.',
    risk: 'high',
  },
  {
    key: 'files',
    label: 'File transfer',
    description: 'Send and receive files. Each transfer is accepted separately.',
    risk: 'medium',
  },
  {
    key: 'deviceInfo',
    label: 'Device information',
    description: 'Share name, browser, OS, screen size, network and battery.',
    risk: 'low',
  },
  {
    key: 'remoteControl',
    label: 'Remote actions',
    description: 'Trigger approved actions such as alerts and media start/stop.',
    risk: 'medium',
  },
];

export type Phase =
  | 'idle'
  | 'creating'
  | 'waiting'
  | 'incoming'
  | 'joining'
  | 'pending'
  | 'connected'
  | 'ended'
  | 'error';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface QualityPreset {
  label: string;
  detail: string;
  width: number;
  height: number;
  frameRate: number;
  maxBitrate: number;
}

export const QUALITY_PRESETS: Record<Quality, QualityPreset> = {
  low: { label: 'Data saver', detail: '360p · 15 fps', width: 640, height: 360, frameRate: 15, maxBitrate: 400_000 },
  medium: { label: 'Balanced', detail: '720p · 24 fps', width: 1280, height: 720, frameRate: 24, maxBitrate: 1_500_000 },
  high: { label: 'HD', detail: '1080p · 30 fps', width: 1920, height: 1080, frameRate: 30, maxBitrate: 3_000_000 },
  ultra: { label: 'Ultra', detail: '1440p · 30 fps', width: 2560, height: 1440, frameRate: 30, maxBitrate: 6_000_000 },
};

export interface NetworkInfo {
  type: string;
  effectiveType: string;
  downlink: number | null;
  rtt: number | null;
  saveData: boolean;
}

export interface DeviceInfo {
  id: string;
  name: string;
  browser: string;
  os: string;
  type: 'mobile' | 'tablet' | 'desktop';
  screen: string;
  dpr: number;
  language: string;
  timezone: string;
  cores: number | null;
  memory: number | null;
  secureContext: boolean;
  touch: boolean;
  networkType: string;
  batteryLevel: number | null;
}

export interface PairingInfo {
  sessionId: string;
  token: string;
  code: string;
  joinUrl: string;
  expiresAt: number;
}

export interface IncomingRequest {
  sessionId: string;
  requestId: string;
  guest: { name: string; info: Partial<DeviceInfo>; deviceId: string; joinedAt: number };
  requestedPermissions: PermissionKey[];
  expiresAt: number;
}

export interface PeerDevice {
  name: string;
  info: Partial<DeviceInfo>;
  deviceId: string;
}

export interface ApprovedSession {
  sessionId: string;
  role: Role;
  permissions: PermissionKey[];
  resumeKey: string;
  peer: PeerDevice;
  iceServers: RTCIceServer[];
}

export type StreamKind = 'screen' | 'camera' | 'host-mic' | 'controller-mic';

export type QualityGrade = 'excellent' | 'good' | 'fair' | 'poor' | 'unknown';

export interface LiveStats {
  rttMs: number | null;
  jitterMs: number | null;
  packetLossPct: number | null;
  bitrateKbps: number | null;
  fps: number | null;
  resolution: string | null;
  localCandidate: string | null;
  remoteCandidate: string | null;
  transport: string;
  quality: QualityGrade;
  signalingMs: number | null;
  updatedAt: number;
}

export type TransferStatus =
  | 'awaiting'
  | 'accepted'
  | 'sending'
  | 'receiving'
  | 'complete'
  | 'rejected'
  | 'failed'
  | 'cancelled';

export interface TransferItem {
  id: string;
  name: string;
  size: number;
  mime: string;
  direction: 'in' | 'out';
  status: TransferStatus;
  progress: number;
  speedBps: number | null;
  url?: string;
  error?: string;
  at: number;
}

export interface HistoryEntry {
  id: string;
  peerName: string;
  peerType: string;
  role: Role;
  permissions: PermissionKey[];
  startedAt: number;
  endedAt: number;
  durationSeconds: number;
  transport: string;
  cloud?: boolean;
}

export interface TrustedDevice {
  deviceId: string;
  name: string;
  type: string;
  permissions: PermissionKey[];
  trustedAt: number;
  lastSeen: number;
}

export type RemoteCommand =
  | { type: 'screen:start' }
  | { type: 'screen:stop' }
  | { type: 'camera:start'; facing?: 'user' | 'environment' }
  | { type: 'camera:stop' }
  | { type: 'camera:switch' }
  | { type: 'mic:on' }
  | { type: 'mic:off' }
  | { type: 'quality:set'; quality: Quality }
  | { type: 'notify'; message: string };

export interface CommandResult {
  type: 'ack' | 'error';
  for: string;
  message?: string;
}

export interface SignalMessage {
  kind:
    | 'offer'
    | 'answer'
    | 'candidate'
    | 'stream-info'
    | 'media-state'
    | 'renegotiate'
    | 'command'
    | 'command-result'
    | 'quality';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  streamId?: string;
  label?: StreamKind;
  active?: boolean;
  command?: RemoteCommand;
  result?: CommandResult;
  quality?: Quality;
}

export type LogLevel = 'info' | 'success' | 'warn' | 'error';

export interface LogEntry {
  id: string;
  at: number;
  level: LogLevel;
  text: string;
}
