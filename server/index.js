import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';
import {
  PairingStore,
  PERMISSION_KEYS,
  PAIRING_TTL_MS,
  cleanDeviceInfo,
  cleanText,
  hostSessionView,
  requestView,
  peerView,
} from './pairing.js';
import { buildIceServers, hasTurn } from './ice.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const GRACE_MS = 45_000;
const DIST_DIR = path.resolve(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  maxHttpBufferSize: 1_000_000,
  pingInterval: 20_000,
  pingTimeout: 25_000,
  cors: { origin: true, credentials: true },
});

const store = new PairingStore();
const startedAt = Date.now();

app.disable('x-powered-by');
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), display-capture=(self), fullscreen=(self)');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  next();
});
app.use(express.json({ limit: '64kb' }));

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    service: 'phone-connect-signaling',
    version: '1.0.0',
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    activeSessions: store.size,
    turn: hasTurn(),
    pairingTtlSeconds: Math.round(PAIRING_TTL_MS / 1000),
  });
});

app.get('/api/ice-servers', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json({ iceServers: buildIceServers(), turn: hasTurn() });
});

app.get('/api/config', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const url = (process.env.SUPABASE_URL || '').trim();
  const anonKey = (process.env.SUPABASE_ANON_KEY || '').trim();
  res.json({
    supabase: url && anonKey ? { url, anonKey } : null,
    turn: hasTurn(),
    maxFileBytes: 300 * 1024 * 1024,
    pairingTtlSeconds: Math.round(PAIRING_TTL_MS / 1000),
  });
});

if (fs.existsSync(DIST_DIR)) {
  app.use(
    express.static(DIST_DIR, {
      index: false,
      setHeaders(res, filePath) {
        if (filePath.endsWith('index.html') || filePath.endsWith('sw.js') || filePath.endsWith('.webmanifest')) {
          res.setHeader('Cache-Control', 'no-cache');
        } else if (/\.[0-9a-f]{8,}\.(js|css|woff2|png|svg)$/.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
} else {
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    return res
      .status(503)
      .type('text/plain')
      .send('Client bundle not built yet. Run `npm run build` (or use `npm run dev` for the Vite dev server).');
  });
}

app.use((err, _req, res, _next) => {
  console.error('[http] unhandled error:', err?.message || err);
  if (!res.headersSent) res.status(500).json({ error: 'internal_error' });
});

/* ────────────────────────── rate limiting ────────────────────────── */

const buckets = new Map();

function allow(socketId, action, max, windowMs) {
  const now = Date.now();
  const key = `${socketId}:${action}`;
  const entry = buckets.get(key);
  if (!entry || now - entry.start > windowMs) {
    buckets.set(key, { start: now, count: 1 });
    return true;
  }
  entry.count += 1;
  return entry.count <= max;
}

setInterval(() => {
  const cutoff = Date.now() - 10 * 60 * 1000;
  for (const [key, entry] of buckets) if (entry.start < cutoff) buckets.delete(key);
}, 60 * 1000).unref();

/* ────────────────────────── helpers ────────────────────────── */

function originOf(socket) {
  const headers = socket.handshake.headers || {};
  const proto = String(headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
  const host = String(headers['x-forwarded-host'] || headers.host || '').split(',')[0].trim();
  return host ? `${proto}://${host}` : '';
}

function ackOf(ack) {
  return typeof ack === 'function' ? ack : () => {};
}

function peerOf(session, socketId) {
  if (session.host.socketId === socketId) return session.guest?.socketId || null;
  if (session.guest?.socketId === socketId) return session.host.socketId;
  return null;
}

function isParticipant(session, socketId) {
  return session.host.socketId === socketId || session.guest?.socketId === socketId;
}

const graceTimers = new Map();

function clearGrace(sessionId) {
  for (const [key, timer] of graceTimers) {
    if (key.startsWith(`${sessionId}:`)) {
      clearTimeout(timer);
      graceTimers.delete(key);
    }
  }
}

/** Keep a paired session alive briefly so a phone that drops Wi-Fi can resume. */
function scheduleGraceTeardown(session, role, reason) {
  const key = `${session.id}:${role}`;
  if (graceTimers.has(key)) return;
  const timer = setTimeout(() => {
    graceTimers.delete(key);
    const current = store.getById(session.id);
    if (!current || current.status !== 'paired') return;
    const participant = role === 'host' ? current.host : current.guest;
    if (participant && participant.socketId) return;
    teardown(current, reason);
  }, GRACE_MS);
  if (typeof timer.unref === 'function') timer.unref();
  graceTimers.set(key, timer);
}

function teardown(session, reason, exceptSocketId) {
  clearGrace(session.id);
  const room = `s:${session.id}`;
  const socketsInRoom = io.sockets.adapter.rooms.get(room);
  if (socketsInRoom) {
    for (const socketId of socketsInRoom) {
      if (socketId === exceptSocketId) continue;
      io.to(socketId).emit('peer:left', { sessionId: session.id, reason });
    }
  }
  io.in(room).socketsLeave(room);
  store.close(session);
}

/* ────────────────────────── signaling ────────────────────────── */

io.on('connection', (socket) => {
  socket.emit('server:hello', {
    serverTime: Date.now(),
    pairingTtlSeconds: Math.round(PAIRING_TTL_MS / 1000),
    turn: hasTurn(),
  });

  socket.on('session:create', (payload, ack) => {
    const reply = ackOf(ack);
    if (!allow(socket.id, 'create', 8, 60_000)) {
      reply({ ok: false, error: 'rate_limited', message: 'Too many pairing sessions. Wait a minute and try again.' });
      return;
    }
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.create({
      hostSocketId: socket.id,
      hostName: cleanText(body.deviceName, 48) || 'Unnamed device',
      hostInfo: cleanDeviceInfo(body.deviceInfo),
      hostDeviceId: cleanText(body.deviceId, 64),
    });
    socket.join(`host:${session.id}`);
    reply({ ok: true, session: hostSessionView(session, originOf(socket)), iceServers: buildIceServers() });
  });

  socket.on('session:regenerate', (payload, ack) => {
    const reply = ackOf(ack);
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || session.host.socketId !== socket.id) {
      reply({ ok: false, error: 'not_found' });
      return;
    }
    if (!allow(socket.id, 'regenerate', 10, 60_000)) {
      reply({ ok: false, error: 'rate_limited', message: 'Please wait before generating a new code.' });
      return;
    }
    if (session.status === 'paired') {
      reply({ ok: false, error: 'paired', message: 'This session is already connected.' });
      return;
    }
    const fresh = store.create({
      hostSocketId: socket.id,
      hostName: session.host.name,
      hostInfo: session.host.info,
      hostDeviceId: session.host.deviceId,
    });
    socket.leave(`host:${session.id}`);
    store.close(session);
    socket.join(`host:${fresh.id}`);
    reply({ ok: true, session: hostSessionView(fresh, originOf(socket)) });
  });

  socket.on('session:cancel', (payload, ack) => {
    const reply = ackOf(ack);
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || session.host.socketId !== socket.id) {
      reply({ ok: false, error: 'not_found' });
      return;
    }
    if (session.guest?.socketId) {
      io.to(session.guest.socketId).emit('pair:rejected', {
        sessionId: session.id,
        reason: 'host_cancelled',
        message: 'The host cancelled this pairing session.',
      });
    }
    store.close(session);
    reply({ ok: true });
  });

  socket.on('session:join', (payload, ack) => {
    const reply = ackOf(ack);
    if (!allow(socket.id, 'join', 15, 60_000)) {
      reply({ ok: false, error: 'rate_limited', message: 'Too many pairing attempts. Wait a minute and try again.' });
      return;
    }
    const body = payload && typeof payload === 'object' ? payload : {};
    const token = cleanText(body.token, 128);
    const code = cleanText(body.code, 12).replace(/\D/g, '');
    const session = store.getByToken(token) || store.getByCode(code);
    if (!session) {
      reply({ ok: false, error: 'not_found', message: 'That pairing code is invalid or has expired. Ask the host for a new one.' });
      return;
    }
    if (session.status === 'closed') {
      reply({ ok: false, error: 'not_found', message: 'This pairing session has ended.' });
      return;
    }
    if (Date.now() > session.expiresAt) {
      store.close(session);
      reply({ ok: false, error: 'expired', message: 'This pairing code expired. Ask the host to generate a new one.' });
      return;
    }
    if (session.status === 'paired') {
      reply({ ok: false, error: 'already_paired', message: 'This device is already connected to another controller.' });
      return;
    }
    if (session.guest && session.guest.socketId !== socket.id) {
      reply({ ok: false, error: 'busy', message: 'Another device is already waiting for approval on this session.' });
      return;
    }
    if (session.host.socketId === socket.id) {
      reply({ ok: false, error: 'self', message: 'This is the host device. Open the link on the other phone.' });
      return;
    }

    const requestId = store.attachGuest(session, {
      socketId: socket.id,
      name: cleanText(body.deviceName, 48) || 'Unnamed device',
      info: cleanDeviceInfo(body.deviceInfo),
      deviceId: cleanText(body.deviceId, 64),
      permissions: Array.isArray(body.permissions)
        ? PERMISSION_KEYS.filter((key) => body.permissions.includes(key))
        : [],
    });
    socket.join(`host:${session.id}`);
    reply({
      ok: true,
      sessionId: session.id,
      requestId,
      hostName: session.host.name,
      hostInfo: session.host.info,
      expiresAt: session.expiresAt,
      iceServers: buildIceServers(),
    });
    io.to(session.host.socketId).emit('pair:request', requestView(session));
  });

  socket.on('session:respond', (payload, ack) => {
    const reply = ackOf(ack);
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || session.host.socketId !== socket.id) {
      reply({ ok: false, error: 'not_found' });
      return;
    }
    if (session.status !== 'pending' || !session.guest) {
      reply({ ok: false, error: 'no_request', message: 'There is no pending connection request.' });
      return;
    }
    if (body.requestId && session.requestId && body.requestId !== session.requestId) {
      reply({ ok: false, error: 'stale_request', message: 'This request is no longer valid.' });
      return;
    }
    if (!body.approve) {
      const guestSocketId = session.guest.socketId;
      io.to(guestSocketId).emit('pair:rejected', {
        sessionId: session.id,
        reason: 'host_declined',
        message: 'The host declined this connection request.',
      });
      store.clearGuest(session);
      reply({ ok: true, approved: false });
      return;
    }

    const requested = Array.isArray(body.permissions) ? body.permissions : [];
    const permissions = PERMISSION_KEYS.filter((key) => requested.includes(key));
    store.approve(session, permissions);

    const room = `s:${session.id}`;
    io.sockets.sockets.get(session.host.socketId)?.join(room);
    io.sockets.sockets.get(session.guest.socketId)?.join(room);

    io.to(session.host.socketId).emit('pair:approved', {
      sessionId: session.id,
      role: 'host',
      permissions,
      resumeKey: session.host.resumeKey,
      peer: peerView(session, 'host'),
      iceServers: buildIceServers(),
    });
    io.to(session.guest.socketId).emit('pair:approved', {
      sessionId: session.id,
      role: 'controller',
      permissions,
      resumeKey: session.guest.resumeKey,
      peer: peerView(session, 'controller'),
      iceServers: buildIceServers(),
    });
    reply({ ok: true, approved: true, permissions });
  });

  socket.on('relay', (payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || session.status !== 'paired' || !isParticipant(session, socket.id)) return;
    if (!allow(socket.id, 'relay', 600, 60_000)) return;
    const target = peerOf(session, socket.id);
    if (!target) return;
    session.relayed += 1;
    io.to(target).emit('relay', { sessionId: session.id, message: body.message });
  });

  socket.on('session:permissions', (payload, ack) => {
    const reply = ackOf(ack);
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || !isParticipant(session, socket.id)) {
      reply({ ok: false, error: 'not_found' });
      return;
    }
    if (session.status !== 'paired') {
      reply({ ok: false, error: 'not_paired' });
      return;
    }
    const requested = Array.isArray(body.permissions) ? body.permissions : [];
    session.permissions = PERMISSION_KEYS.filter((key) => requested.includes(key));
    const target = peerOf(session, socket.id);
    if (target) {
      io.to(target).emit('permissions:update', {
        sessionId: session.id,
        permissions: session.permissions,
      });
    }
    reply({ ok: true, permissions: session.permissions });
  });

  socket.on('session:end', (payload) => {
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || !isParticipant(session, socket.id)) return;
    const reason = cleanText(body.reason, 32) || 'disconnected';
    teardown(session, reason, socket.id);
  });

  socket.on('session:resume', (payload, ack) => {
    const reply = ackOf(ack);
    const body = payload && typeof payload === 'object' ? payload : {};
    const session = store.getById(cleanText(body.sessionId, 64));
    if (!session || session.status !== 'paired') {
      reply({ ok: false, error: 'not_found' });
      return;
    }
    const role = body.role === 'host' ? 'host' : 'controller';
    const participant = role === 'host' ? session.host : session.guest;
    if (!participant || participant.resumeKey !== cleanText(body.resumeKey, 128)) {
      reply({ ok: false, error: 'invalid_resume' });
      return;
    }
    participant.socketId = socket.id;
    clearGrace(session.id);
    socket.join(`s:${session.id}`);
    const other = role === 'host' ? session.guest?.socketId : session.host.socketId;
    if (other) io.to(other).emit('peer:reconnected', { role });
    reply({
      ok: true,
      permissions: session.permissions,
      peer: peerView(session, role),
      iceServers: buildIceServers(),
    });
  });

  socket.on('latency:ping', (sentAt, ack) => {
    if (typeof ack === 'function') ack({ sentAt, serverTime: Date.now() });
  });

  socket.on('disconnect', () => {
    for (const session of store.all()) {
      if (session.host.socketId === socket.id) {
        session.host.socketId = '';
        if (session.status === 'paired') {
          if (session.guest?.socketId) {
            io.to(session.guest.socketId).emit('peer:reconnecting', { role: 'host' });
          }
          scheduleGraceTeardown(session, 'host', 'host_offline');
        } else {
          if (session.guest?.socketId) {
            io.to(session.guest.socketId).emit('peer:left', { sessionId: session.id, reason: 'host_offline' });
          }
          store.close(session);
        }
        continue;
      }
      if (session.guest?.socketId === socket.id) {
        session.guest.socketId = '';
        if (session.status === 'paired') {
          io.to(session.host.socketId).emit('peer:reconnecting', { role: 'controller' });
          scheduleGraceTeardown(session, 'controller', 'controller_offline');
        } else {
          io.to(session.host.socketId).emit('pair:cancelled', { sessionId: session.id, reason: 'controller_left' });
          store.clearGuest(session);
        }
      }
    }
  });
});

setInterval(() => {
  for (const session of store.sweep()) {
    io.to(session.host.socketId).emit('session:expired', {
      sessionId: session.id,
      message: 'The pairing code expired. Generate a new one to keep waiting.',
    });
    if (session.guest?.socketId) {
      io.to(session.guest.socketId).emit('pair:rejected', {
        sessionId: session.id,
        reason: 'expired',
        message: 'The pairing code expired before the host approved it.',
      });
    }
  }
}, 10_000).unref();

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[phone-connect] signaling + static server listening on 0.0.0.0:${PORT}`);
  console.log(`[phone-connect] TURN relay: ${hasTurn() ? 'configured' : 'not configured (STUN only)'}`);
});
