import type { DeviceInfo, NetworkInfo } from './types';
import { getDeviceId, getNickname } from './identity';

interface BatteryLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface ConnectionLike {
  type?: string;
  effectiveType?: string;
  downlink?: number;
  rtt?: number;
  saveData?: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NavigatorExtras extends Navigator {
  getBattery?: () => Promise<BatteryLike>;
  connection?: ConnectionLike;
  deviceMemory?: number;
  userAgentData?: { platform?: string; mobile?: boolean };
}

const nav = (): NavigatorExtras => navigator as NavigatorExtras;

export function parseBrowser(ua: string): string {
  if (/Edg\//i.test(ua)) return 'Edge';
  if (/OPR\//i.test(ua) || /Opera/i.test(ua)) return 'Opera';
  if (/SamsungBrowser/i.test(ua)) return 'Samsung Internet';
  if (/Firefox\/|FxiOS/i.test(ua)) return 'Firefox';
  if (/CriOS/i.test(ua)) return 'Chrome (iOS)';
  if (/Chrome\//i.test(ua)) return 'Chrome';
  if (/Safari\//i.test(ua)) return 'Safari';
  return 'Unknown browser';
}

export function parseOS(ua: string): string {
  const android = ua.match(/Android\s([\d.]+)/i);
  if (android) return `Android ${android[1]}`;
  const ios = ua.match(/(?:iPhone OS|CPU OS)\s([\d_]+)/i);
  if (ios) return `iOS ${ios[1].replace(/_/g, '.')}`;
  if (/iPad/i.test(ua)) return 'iPadOS';
  if (/Windows NT 10/i.test(ua)) return 'Windows';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac OS X/i.test(ua)) return 'macOS';
  if (/CrOS/i.test(ua)) return 'ChromeOS';
  if (/Linux/i.test(ua)) return 'Linux';
  return 'Unknown OS';
}

export function detectFormFactor(ua: string): DeviceInfo['type'] {
  if (/iPad|Tablet|PlayBook|Silk/i.test(ua)) return 'tablet';
  if (/Android/i.test(ua) && !/Mobile/i.test(ua)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return 'mobile';
  return 'desktop';
}

export function readNetwork(): NetworkInfo | null {
  const connection = nav().connection;
  if (!connection) return null;
  return {
    type: connection.type || 'unknown',
    effectiveType: connection.effectiveType || 'unknown',
    downlink: typeof connection.downlink === 'number' ? connection.downlink : null,
    rtt: typeof connection.rtt === 'number' ? connection.rtt : null,
    saveData: Boolean(connection.saveData),
  };
}

export async function readBattery(): Promise<BatteryLike | null> {
  try {
    if (typeof nav().getBattery !== 'function') return null;
    return await nav().getBattery!();
  } catch {
    return null;
  }
}

export function collectDeviceInfo(): DeviceInfo {
  const ua = navigator.userAgent;
  const network = readNetwork();
  return {
    id: getDeviceId(),
    name: getNickname() || defaultDeviceName(),
    browser: parseBrowser(ua),
    os: parseOS(ua),
    type: detectFormFactor(ua),
    screen: `${window.screen.width}×${window.screen.height}`,
    dpr: Number(window.devicePixelRatio?.toFixed(2) ?? 1),
    language: navigator.language || 'unknown',
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'unknown',
    cores: typeof navigator.hardwareConcurrency === 'number' ? navigator.hardwareConcurrency : null,
    memory: typeof nav().deviceMemory === 'number' ? (nav().deviceMemory as number) : null,
    secureContext: window.isSecureContext,
    touch: navigator.maxTouchPoints > 0,
    networkType: network ? network.effectiveType : 'unknown',
    batteryLevel: null,
  };
}

export function defaultDeviceName(): string {
  const ua = navigator.userAgent;
  return `${parseOS(ua)} · ${parseBrowser(ua)}`;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** exponent;
  return `${value >= 100 || exponent === 0 ? Math.round(value) : value.toFixed(1)} ${units[exponent]}`;
}

export function formatSpeed(bps: number | null): string {
  if (!bps || bps <= 0) return '—';
  return `${formatBytes(bps)}/s`;
}

export function formatDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
  if (m > 0) return `${m}m ${String(s).padStart(2, '0')}s`;
  return `${s}s`;
}

export function formatClock(timestamp: number): string {
  return new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function secondsAgo(timestamp: number): number {
  return Math.max(0, Math.round((Date.now() - timestamp) / 1000));
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function supports(api: string): boolean {
  switch (api) {
    case 'display':
      return typeof navigator.mediaDevices !== 'undefined' && 'getDisplayMedia' in navigator.mediaDevices;
    case 'camera':
    case 'microphone':
      return typeof navigator.mediaDevices !== 'undefined' && 'getUserMedia' in navigator.mediaDevices;
    case 'webrtc':
      return typeof RTCPeerConnection !== 'undefined';
    case 'datachannel':
      return typeof RTCPeerConnection !== 'undefined';
    case 'battery':
      return typeof nav().getBattery === 'function';
    case 'network':
      return typeof nav().connection !== 'undefined';
    default:
      return false;
  }
}
