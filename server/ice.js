/**
 * ICE server configuration.
 *
 * STUN is always available (public Google STUN). TURN is optional and comes
 * from the environment so a relay can be added for strict NATs / carrier
 * networks without a code change.
 *
 *   TURN_URL=turn:host:3478?transport=udp,turns:host:5349?transport=tcp
 *   TURN_USERNAME=...
 *   TURN_CREDENTIAL=...
 */
export function buildIceServers() {
  const iceServers = [
    {
      urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
    },
  ];

  const rawUrls = process.env.TURN_URL || process.env.TURN_URLS || '';
  const urls = rawUrls
    .split(',')
    .map((value) => value.trim())
    .filter((value) => /^(turns?|stuns?):/i.test(value));

  if (urls.length > 0) {
    const username = (process.env.TURN_USERNAME || '').trim();
    const credential = (process.env.TURN_CREDENTIAL || '').trim();
    const turn = { urls };
    if (username) turn.username = username;
    if (credential) turn.credential = credential;
    iceServers.push(turn);
  }

  return iceServers;
}

export function hasTurn() {
  return buildIceServers().some((server) =>
    (Array.isArray(server.urls) ? server.urls : [server.urls]).some((url) => /^turns?:/i.test(url)),
  );
}
