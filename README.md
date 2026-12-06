# PHONE CONNECT

**Two devices. One secure connection.**

PHONE CONNECT is a working cross-device remote-access platform. Phone A opens a pairing
session, shows a QR code and a six-digit code, Phone B joins from any network, the host
explicitly approves each capability, and both devices then run a real encrypted WebRTC
session: live screen, live camera, two-way audio, file transfer, device telemetry and
browser-level remote actions.

No fake dashboards, no demo devices, no simulated streams. Every value on screen comes from a
live browser API, and anything the browser or operating system cannot do is labelled as such
instead of being faked.

---

## 1. What is implemented

| Area | Implementation |
| --- | --- |
| Pairing | Expiring server-side session, QR code (deep link with one-time token), six-digit code, animated waiting state, regeneration, cancel |
| Consent | Host approval sheet listing every requested permission with risk level; per-permission approve/decline; revocable at any time from the dashboard |
| Screen sharing | `getDisplayMedia` from the host, streamed over WebRTC, fullscreen, four quality presets, live latency/bitrate/fps readout |
| Camera | Host camera over WebRTC, front/rear switching (`facingMode`), camera-off control, controller-side snapshot |
| Audio | Two-way `getUserMedia` audio, mute/unmute both directions, live mic status |
| Files | Chunked binary transfer over a dedicated `RTCDataChannel` (16 KiB chunks, 1 MiB backpressure window), progress, size, speed, per-transfer accept/reject, 300 MB cap |
| Device info | Real name, platform, browser engine, screen, pixel ratio, battery (where exposed), network type, effective bandwidth, connection duration |
| Remote interaction | Browser-supported actions only: request screen/camera start, switch camera, set quality, mute/unmute, request a snapshot, request fullscreen, send a ping/attention signal — all executed by the host browser after approval |
| Diagnostics | ICE transport (`direct`/`relay`), RTT, bitrate, frames per second, jitter, packet loss, signaling latency, TURN availability, session countdown |
| History & trust | Local connection history, optional Supabase cloud history, authorized-device profiles, device nickname, one-click disconnect, session timeout |
| UI | Dark navy/black base, electric-blue→violet gradients, glassmorphism, neon borders, framer-motion transitions, animated connection indicators, light/dark toggle, mobile-first responsive layout, installable PWA |

### Deliberate limitations (not bugs)

A website **cannot** take over an entire Android or iOS device. Full-device remote control
requires a separately installed native app with accessibility permissions and OS-level
consent, so PHONE CONNECT implements only what browser APIs allow and says so in the
interface. See §8 for the full list.

---

## 2. Architecture

```
Browser (host)  ── Socket.IO signaling ──┐
                                         ├── Node/Express server (also serves the built client)
Browser (controller) ── Socket.IO ───────┘
        │
        └── WebRTC peer connection (DTLS-SRTP encrypted, media + data channels)
```

* **`server/index.js`** — Express 5 + Socket.IO. Pairing lifecycle, approval relay, SDP/ICE
  relay, permission updates, rate limiting, resume-with-grace, static hosting and SPA
  fallback.
* **`server/pairing.js`** — `PairingStore`: cryptographically random session id, one-time
  token and six-digit code, TTL sweeping, permission allow-list, sanitised device info.
* **`server/ice.js`** — STUN defaults plus optional TURN credentials from environment
  variables (never shipped to the client from source).
* **`client/src/state/ConnectContext.tsx`** — the single session state machine
  (`idle → creating → waiting → incoming → pending → connected → ended`), socket wiring,
  permission enforcement, history, notices.
* **`client/src/lib/peer.ts`** — `PeerLink`: RTCPeerConnection lifecycle, perfect-negotiation
  renegotiation for adding/removing tracks, data-channel file protocol, `getStats()` sampling.
* **`client/src/lib/cloud.ts`** — optional Supabase history (anonymous auth + RLS), fully
  optional at runtime.
* **`client/src/lib/storage.ts`** — local history, trusted devices, preferred permissions,
  nickname.

Signaling carries only SDP/ICE and control messages. Media and files never touch the server
unless a TURN relay is configured for a network that needs one — and even then the relay
forwards encrypted packets it cannot decrypt.

---

## 3. Run locally

```bash
npm install
npm run build      # typecheck + production client bundle
npm start          # Express + Socket.IO on http://localhost:3000
```

Development with hot reload:

```bash
npm run dev:server   # signaling on :3000
npm run dev          # Vite on :5173, proxies /api and /socket.io to :3000
```

Other scripts: `npm run typecheck`, `npm run preview`.

To test two devices on one machine, open the app in two different browsers (or a normal and a
private window), host in one, join with the six-digit code in the other.

> Camera, microphone and screen capture require a secure context. `localhost` is treated as
> secure; any other host must be served over **HTTPS** (the deployed app is).

---

## 4. Environment variables

Everything is optional — the app runs with public STUN servers and local history only. See
`.env.example`. In AppJet, add these under **Settings → Environment variables**; they are
injected into the deployed container.

| Variable | Purpose |
| --- | --- |
| `PORT` | HTTP port (platform-provided; defaults to 3000) |
| `TURN_URL` | Comma-separated TURN/TURNS URLs, e.g. `turn:host:3478?transport=udp,turns:host:5349?transport=tcp` |
| `TURN_USERNAME` | TURN credential username |
| `TURN_CREDENTIAL` | TURN credential password |
| `SUPABASE_URL` | Supabase project URL (cloud history only) |
| `SUPABASE_ANON_KEY` | Supabase anon key (RLS-protected) |

The server exposes `GET /api/config` and `GET /api/ice-servers` so the browser learns the TURN
and Supabase settings at runtime without any secret living in the bundle.

---

## 5. Connecting two phones on different networks

1. Deploy the app (or run it behind HTTPS with a public URL). Both phones open the same URL.
2. **Phone A** → *Host this device*. A pairing session is created and a QR code plus six-digit
   code appear. The code expires (default 300 s) and can be regenerated.
3. **Phone B** → *Join a device*. Scan the QR code with the in-page scanner, open the link, or
   type the six-digit code.
4. Phone B selects the capabilities it is asking for and sends the request.
5. **Phone A** sees the approval sheet with the requesting device and every permission. It
   approves or declines, and can trim individual permissions.
6. Both devices join the session room, exchange SDP/ICE through the server and connect
   peer-to-peer. Only then does Phone B see the dashboard.
7. Screen, camera and mic are *still* started by the host device on demand — the host's browser
   picker/permission prompt appears each time, and the system "sharing" indicator stays visible.

Why cross-network works: signaling is a normal HTTPS/WSS connection to the server, and the
media path is negotiated by ICE using STUN (public IP discovery) and, when required, TURN
(relay). Different Wi-Fi networks and mobile data work as long as at least one path is
reachable.

---

## 6. TURN configuration (strict NATs, corporate Wi-Fi, some carriers)

Without TURN most home-Wi-Fi ↔ mobile-data pairs connect directly. Symmetric NAT, corporate
firewalls and some 4G/5G carriers block that path, and the dashboard will report
`transport: unknown` or stay in "connecting".

1. Get TURN credentials from any provider (self-hosted **coturn**, Twilio Network Traversal,
   Metered, Cloudflare Calls…).
2. For coturn, a minimal `turnserver.conf`:

   ```conf
   listening-port=3478
   tls-listening-port=5349
   fingerprint
   lt-cred-mech
   realm=example.com
   user=phoneconnect:super-secret-turn-password
   cert=/etc/letsencrypt/live/turn.example.com/fullchain.pem
   pkey=/etc/letsencrypt/live/turn.example.com/privkey.pem
   min-port=49160
   max-port=49200
   ```

3. Expose UDP **3478** and TCP/TLS **5349** (plus the relay port range) and set:

   ```
   TURN_URL=turn:turn.example.com:3478?transport=udp,turns:turn.example.com:5349?transport=tcp
   TURN_USERNAME=phoneconnect
   TURN_CREDENTIAL=super-secret-turn-password
   ```

4. Restart the app. `GET /api/health` reports `"turn": true`, the header badge switches to
   "TURN relay ready", and diagnostics show `relay` when the relay path is used.

Credentials are delivered per session from the server, never baked into the client bundle.

---

## 7. Optional Supabase history

1. Create a Supabase project and enable **anonymous sign-in** (Authentication → Providers).
2. Run `supabase/schema.sql` in the SQL editor: creates `connection_history`, enables RLS with
   own-row policies, and prunes each user to the newest 50 rows.
3. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY`, redeploy. The dashboard shows "Cloud history
   synced"; without it, history stays in `localStorage` per device.

---

## 8. Browser and OS limitations

| Capability | Reality |
| --- | --- |
| Screen capture | `getDisplayMedia` is unavailable on **iOS/iPadOS Safari** and most mobile browsers; on Android Chrome it works but captures the whole screen with a persistent system indicator. Desktop Chrome/Edge/Safari/Firefox support it. |
| Camera & mic | Supported on iOS Safari 14.3+, Android Chrome, and desktop browsers over HTTPS. Camera switching depends on the device exposing multiple video inputs. |
| Backgrounding | iOS/Android suspend camera/mic capture when the browser is backgrounded or the screen locks. The stream stops and the app reports it. |
| Full-device control | Impossible from a website. Needs a native app with accessibility/device-owner permissions. Remote actions here are limited to what the host browser executes voluntarily. |
| System audio capture | Only offered by some desktop browsers and never on mobile; not exposed in this app. |
| Battery level | `navigator.getBattery` is Chromium-only and increasingly restricted; shown as "not exposed" elsewhere. |
| Network type / bandwidth | `navigator.connection` is Chromium-only. |
| PWA install | Android/desktop Chromium show the install prompt; iOS uses Share → *Add to Home Screen*. |
| File transfer | Works in all current browsers; very large files depend on available memory because chunks are buffered in the page. |

---

## 9. Security model

* Pairing tokens are random, single-use, short-lived (300 s default) and never contain
  permanent credentials; the six-digit code is only valid inside the same TTL.
* The controller cannot receive anything before the host approves, and the host can approve a
  subset of requested permissions.
* Permissions are re-checked on both sides for every action (start screen, start camera, send
  file, remote command) — not just at approval time.
* Any permission can be revoked mid-session; revoking stops the corresponding track immediately.
* Either device can end the session instantly; the server tears down the room and both peers
  close their connection.
* WebRTC media and data channels are encrypted with DTLS-SRTP; signaling runs over HTTPS/WSS.
* The server keeps session state in memory only, sanitises all client-provided strings and
  device info, rate-limits create/join/relay actions, and stores no files.
* Files are only held in the receiving device's memory until the user saves them.
* Security headers (`nosniff`, `SAMEORIGIN`, `Referrer-Policy`, a restrictive
  `Permissions-Policy`) are set by the server.

---

## 10. Deployment

The single Node process serves the built client and the signaling API on `PORT`, bound to
`0.0.0.0`, so any container host works (AppJet, Render, Fly.io, Railway…).

```bash
npm install
npm run build
npm start
```

For AppJet: the repository already includes a Dockerfile and port configuration; add the
optional environment variables above, then deploy. The client must be built before `npm start`
(the Dockerfile does this).

For a split deployment (static frontend + separate backend), host the client on any static
host, point `/api` and `/socket.io` at the backend origin, and make sure both are HTTPS —
mixed content blocks camera/mic and WebSocket upgrades.

---

## 11. Project layout

```
client/
  index.html                 app shell, meta, PWA links
  public/manifest.webmanifest, public/icons/*
  src/
    App.tsx                  phase → screen routing, ended-session summary
    components/              Header, Landing, HostPanel, JoinPanel, ApprovalSheet,
                             Dashboard, NoticeToast, Background, ui primitives
    components/panels/       MediaPanels (screen/camera/audio), FilesPanel, InfoPanels
    state/ConnectContext.tsx session state machine, socket wiring, permissions, history
    lib/peer.ts              WebRTC link, renegotiation, data-channel file protocol, stats
    lib/device.ts            real device/battery/network probing
    lib/cloud.ts             optional Supabase history
    lib/storage.ts           local history, trusted devices, preferences
    lib/types.ts             shared types, permission metadata, quality presets
server/
  index.js                   Express + Socket.IO signaling, ICE/config endpoints, static host
  pairing.js                 PairingStore, TTL, sanitisation, session views
  ice.js                     STUN/TURN ICE server construction
supabase/schema.sql          optional cloud history table, RLS policies, pruning
```
