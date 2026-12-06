import crypto from 'node:crypto';

/** Permissions a controller can request from a host. */
export const PERMISSION_KEYS = ['screen', 'camera', 'microphone', 'files', 'deviceInfo', 'remoteControl'];

/** How long a pairing token / 6-digit code stays valid. */
export const PAIRING_TTL_MS = 5 * 60 * 1000;

const randomToken = () => crypto.randomBytes(24).toString('base64url');
const randomId = () => crypto.randomBytes(9).toString('base64url');
const randomCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

/** Strip control characters and clamp length on everything a peer sends. */
export function cleanText(value, max = 64) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const INFO_FIELDS = [
  'browser',
  'os',
  'type',
  'screen',
  'dpr',
  'language',
  'timezone',
  'cores',
  'memory',
  'secureContext',
  'touch',
  'networkType',
  'batteryLevel',
];

/** Only whitelisted, length-limited device info is ever stored or relayed. */
export function cleanDeviceInfo(info) {
  const out = {};
  if (!info || typeof info !== 'object') return out;
  for (const key of INFO_FIELDS) {
    const value = info[key];
    if (typeof value === 'string') out[key] = cleanText(value, 64);
    else if (typeof value === 'number' && Number.isFinite(value)) out[key] = value;
    else if (typeof value === 'boolean') out[key] = value;
  }
  return out;
}

export class PairingStore {
  #byToken = new Map();
  #byCode = new Map();
  #byId = new Map();

  create({ hostSocketId, hostName, hostInfo, hostDeviceId }) {
    const now = Date.now();
    const session = {
      id: randomId(),
      token: randomToken(),
      code: this.#uniqueCode(),
      host: {
        socketId: hostSocketId,
        name: hostName || 'Unnamed device',
        info: hostInfo || {},
        deviceId: hostDeviceId || '',
        resumeKey: '',
      },
      guest: null,
      status: 'waiting', // waiting | pending | paired | closed
      createdAt: now,
      expiresAt: now + PAIRING_TTL_MS,
      permissions: [],
      requestId: null,
      joinAttempts: 0,
      relayed: 0,
    };
    this.#byToken.set(session.token, session);
    this.#byCode.set(session.code, session);
    this.#byId.set(session.id, session);
    return session;
  }

  #uniqueCode() {
    for (let i = 0; i < 40; i += 1) {
      const code = randomCode();
      if (!this.#byCode.has(code)) return code;
    }
    // Extremely unlikely fallback: derive a deterministic unused code.
    let code = randomCode();
    while (this.#byCode.has(code)) code = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
    return code;
  }

  getByToken(token) {
    if (!token || typeof token !== 'string') return null;
    return this.#byToken.get(token.slice(0, 128)) || null;
  }

  getByCode(code) {
    if (!code || typeof code !== 'string') return null;
    return this.#byCode.get(code.replace(/\D/g, '').slice(0, 6)) || null;
  }

  getById(id) {
    if (!id || typeof id !== 'string') return null;
    return this.#byId.get(id) || null;
  }

  all() {
    return [...this.#byId.values()];
  }

  get size() {
    return this.#byId.size;
  }

  attachGuest(session, { socketId, name, info, deviceId, permissions }) {
    session.guest = {
      socketId,
      name: name || 'Unnamed device',
      info: info || {},
      deviceId: deviceId || '',
      permissions: Array.isArray(permissions) ? permissions : [],
      resumeKey: '',
      joinedAt: Date.now(),
    };
    session.status = 'pending';
    session.requestId = randomId();
    session.joinAttempts += 1;
    return session.requestId;
  }

  clearGuest(session) {
    session.guest = null;
    session.requestId = null;
    if (session.status !== 'closed') session.status = 'waiting';
  }

  approve(session, permissions) {
    session.permissions = PERMISSION_KEYS.filter((key) => permissions.includes(key));
    session.status = 'paired';
    session.host.resumeKey = randomToken();
    session.guest.resumeKey = randomToken();
    session.pairedAt = Date.now();
    return session;
  }

  close(session) {
    session.status = 'closed';
    this.#byToken.delete(session.token);
    this.#byCode.delete(session.code);
    this.#byId.delete(session.id);
  }

  /** Expire pairing windows that were never approved. */
  sweep(now = Date.now()) {
    const expired = [];
    for (const session of this.#byId.values()) {
      if (session.status === 'paired') continue;
      if (now >= session.expiresAt) {
        expired.push(session);
        this.close(session);
      }
    }
    return expired;
  }
}

/** Public view of a host session (never leaks socket ids). */
export function hostSessionView(session, origin) {
  return {
    sessionId: session.id,
    token: session.token,
    code: session.code,
    expiresAt: session.expiresAt,
    joinUrl: origin ? `${origin}/join?token=${encodeURIComponent(session.token)}` : `/join?token=${encodeURIComponent(session.token)}`,
    hostName: session.host.name,
  };
}

/** Public view of a pending request shown to the host. */
export function requestView(session) {
  return {
    sessionId: session.id,
    requestId: session.requestId,
    guest: {
      name: session.guest?.name || 'Unknown device',
      info: session.guest?.info || {},
      deviceId: session.guest?.deviceId || '',
      joinedAt: session.guest?.joinedAt || Date.now(),
    },
    requestedPermissions: session.guest?.permissions?.length ? session.guest.permissions : PERMISSION_KEYS,
    expiresAt: session.expiresAt,
  };
}

/** Public view of the peer after approval. */
export function peerView(session, role) {
  const peer = role === 'host' ? session.guest : session.host;
  return {
    name: peer?.name || 'Unknown device',
    info: peer?.info || {},
    deviceId: peer?.deviceId || '',
  };
}
