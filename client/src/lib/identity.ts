/**
 * Device identity + small preferences.
 *
 * Kept separate from `device.ts` and `storage.ts` so those two modules never
 * import each other (which would create an ES-module cycle).
 */

const PREFIX = 'phoneconnect:';

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
}

export function getDeviceId(): string {
  try {
    const existing = localStorage.getItem(`${PREFIX}device-id`);
    if (existing) return existing;
    const created = uid();
    localStorage.setItem(`${PREFIX}device-id`, created);
    return created;
  } catch {
    return uid();
  }
}

export function getNickname(): string {
  try {
    const saved = localStorage.getItem(`${PREFIX}nickname`);
    if (saved && saved.trim()) return saved.trim().slice(0, 48);
  } catch {
    /* ignore */
  }
  return '';
}

export function setNickname(name: string): void {
  try {
    const clean = name.replace(/[\u0000-\u001f]/g, '').trim().slice(0, 48);
    if (clean) localStorage.setItem(`${PREFIX}nickname`, clean);
    else localStorage.removeItem(`${PREFIX}nickname`);
  } catch {
    /* ignore */
  }
}

export type ThemeMode = 'dark' | 'light';

export function getTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(`${PREFIX}theme`);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    /* ignore */
  }
  return 'dark';
}

export function setTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(`${PREFIX}theme`, theme);
  } catch {
    /* ignore */
  }
}

export function getPreferredPermissions(): string[] {
  try {
    const raw = localStorage.getItem(`${PREFIX}permissions`);
    if (!raw) return ['screen', 'camera', 'microphone', 'files', 'deviceInfo', 'remoteControl'];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    return ['screen', 'camera', 'microphone', 'files', 'deviceInfo', 'remoteControl'];
  }
}

export function setPreferredPermissions(permissions: string[]): void {
  try {
    localStorage.setItem(`${PREFIX}permissions`, JSON.stringify(permissions));
  } catch {
    /* ignore */
  }
}
