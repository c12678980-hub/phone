import type { HistoryEntry, TrustedDevice } from './types';
import { defaultDeviceName, uid } from './device';

const PREFIX = 'phoneconnect:';
const HISTORY_LIMIT = 40;
const TRUST_LIMIT = 25;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    /* storage can be unavailable in private mode — the app still works */
  }
}

export function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(PREFIX + 'device-id');
    if (existing) return existing;
    const created = uid();
    localStorage.setItem(PREFIX + 'device-id', created);
    return created;
  } catch {
    return uid();
  }
}

export function getNickname(): string {
  try {
    const saved = localStorage.getItem(PREFIX + 'nickname');
    if (saved && saved.trim()) return saved.trim().slice(0, 48);
  } catch {
    /* ignore */
  }
  return defaultDeviceName();
}

export function setNickname(name: string): void {
  try {
    const clean = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 48);
    if (clean) localStorage.setItem(PREFIX + 'nickname', clean);
    else localStorage.removeItem(PREFIX + 'nickname');
  } catch {
    /* ignore */
  }
}

export type ThemeMode = 'dark' | 'light';

export function getTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(PREFIX + 'theme');
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  return 'dark';
}

export function setTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(PREFIX + 'theme', theme);
  } catch {
    /* ignore */
  }
}

export function loadHistory(): HistoryEntry[] {
  const rows = read<HistoryEntry[]>('history', []);
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row.id === 'string') : [];
}

export function addHistory(entry: HistoryEntry): HistoryEntry[] {
  const next = [entry, ...loadHistory().filter((row) => row.id !== entry.id)].slice(0, HISTORY_LIMIT);
  write('history', next);
  return next;
}

export function mergeHistory(entries: HistoryEntry[]): HistoryEntry[] {
  const local = loadHistory();
  const seen = new Set<string>();
  const merged: HistoryEntry[] = [];
  for (const row of [...local, ...entries]) {
    if (!row || seen.has(row.id)) continue;
    seen.add(row.id);
    merged.push(row);
  }
  merged.sort((a, b) => b.endedAt - a.endedAt);
  const capped = merged.slice(0, HISTORY_LIMIT);
  write('history', capped);
  return capped;
}

export function clearHistory(): void {
  write('history', []);
}

export function loadTrusted(): TrustedDevice[] {
  const rows = read<TrustedDevice[]>('trusted', []);
  return Array.isArray(rows) ? rows.filter((row) => row && typeof row.deviceId === 'string') : [];
}

export function isTrusted(deviceId: string): boolean {
  if (!deviceId) return false;
  return loadTrusted().some((row) => row.deviceId === deviceId);
}

export function trustDevice(device: Omit<TrustedDevice, 'trustedAt' | 'lastSeen'>): TrustedDevice[] {
  if (!device.deviceId) return loadTrusted();
  const now = Date.now();
  const existing = loadTrusted().filter((row) => row.deviceId !== device.deviceId);
  const next = [{ ...device, trustedAt: now, lastSeen: now }, ...existing].slice(0, TRUST_LIMIT);
  write('trusted', next);
  return next;
}

export function touchTrusted(deviceId: string): TrustedDevice[] {
  if (!deviceId) return loadTrusted();
  const next = loadTrusted().map((row) => (row.deviceId === deviceId ? { ...row, lastSeen: Date.now() } : row));
  write('trusted', next);
  return next;
}

export function revokeTrusted(deviceId: string): TrustedDevice[] {
  const next = loadTrusted().filter((row) => row.deviceId !== deviceId);
  write('trusted', next);
  return next;
}

export function getPreferredPermissions(): string[] {
  return read<string[]>('permissions', ['screen', 'camera', 'microphone', 'files', 'deviceInfo', 'remoteControl']);
}

export function setPreferredPermissions(permissions: string[]): void {
  write('permissions', permissions);
}
