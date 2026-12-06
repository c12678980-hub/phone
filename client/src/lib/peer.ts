import type { MediaState, PeerStats, QualityPreset, RemoteCommand } from './types';

export interface FileMeta {
  id: string;
  name: string;
  size: number;
  type: string;
}

export interface FileOffer extends FileMeta {
  direction: 'in' | 'out';
}

export type PeerStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'closed';

export interface PeerCallbacks {
  onSignalOut: (message: unknown) => void;
  onRemoteStream: (kind: 'screen' | 'camera', stream: MediaStream | null) => void;
  onMediaState: (state: MediaState) => void;
  onStats: (stats: PeerStats) => void;
  onStatus: (status: PeerStatus) => void;
  onFileOffer: (offer: FileOffer) => void;
  onFileProgress: (id: string, sent: number, total: number) => void;
  onFileComplete: (id: string, blob: Blob, meta: FileMeta) => void;
  onFileFailed: (id: string, message: string) => void;
  onFileCancelled: (id: string) => void;
  onRemoteCommand: (command: RemoteCommand) => void;
  onNotice: (message: string, level?: 'info' | 'warn' | 'error') => void;
}

const CHUNK_SIZE = 16 * 1024;
const HEADER_SIZE = 12;
const HIGH_WATER = 1024 * 1024;

interface IncomingTransfer {
  meta: FileMeta;
  parts: BlobPart[];
  received: number;
  chunks: number;
  expectedChunks: number;
}

interface OutgoingTransfer {
  meta: FileMeta;
  file: File;
  cancelled: boolean;
  accepted: boolean;
}

function transferId(): string {
  return Math.random().toString(36).slice(2, 10).padEnd(8, '0');
}

/**
 * One WebRTC link between the two devices.
 *
 * The host is the only offerer (it also owns the data channel) so there is no
 * glare. The controller always answers. Screen/camera/mic tracks are added or
 * replaced by the host after the host approves the request.
 */
export class PeerLink {
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private screenStream: MediaStream | null = null;
  private cameraStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  private screenSender: RTCRtpSender | null = null;
  private cameraSender: RTCRtpSender | null = null;
  private micSender: RTCRtpSender | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private hasRemoteDescription = false;
  private statsTimer: number | null = null;
  private lastBytes = 0;
  private lastBytesAt = 0;
  private inboundStreams = new Map<string, 'screen' | 'camera' | 'mic'>();
  private streamKinds = new Map<string, 'screen' | 'camera' | 'mic'>();
  private incoming = new Map<string, IncomingTransfer>();
  private outgoing = new Map<string, OutgoingTransfer>();
  private pendingIncoming = new Map<string, FileMeta>();
  private stats: PeerStats = {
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
  private closed = false;

  constructor(
    private readonly iceServers: RTCIceServer[],
    private readonly callbacks: PeerCallbacks,
    private readonly isOfferer: boolean,
  ) {}

  /* ───────────────────────── lifecycle ───────────────────────── */

  private ensurePeer(): RTCPeerConnection {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers, iceCandidatePoolSize: 4 });
    this.pc = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate) this.callbacks.onSignalOut({ kind: 'ice', candidate: event.candidate.toJSON() });
    };
    pc.ontrack = (event) => {
      const stream = event.streams[0];
      if (!stream) return;
      const kind = this.streamKinds.get(stream.id);
      if (kind === 'screen' || kind === 'camera') {
        this.callbacks.onRemoteStream(kind, stream);
      } else if (kind === 'mic') {
        /* audio-only stream: surface it as the camera tile's audio, ignored visually */
      } else if (event.track.kind === 'video') {
        // The stream map has not arrived yet: first video is the screen share.
        const hasScreen = this.inboundStreams.get(stream.id) === 'screen';
        const fallback = hasScreen ? 'camera' : 'screen';
        this.inboundStreams.set(stream.id, fallback);
        this.callbacks.onRemoteStream(fallback, stream);
      }
      event.track.onunmute = () => {
        const mapped = this.streamKinds.get(stream.id);
        if (mapped === 'screen' || mapped === 'camera') this.callbacks.onRemoteStream(mapped, stream);
      };
      event.track.onended = () => {
        const mapped = this.streamKinds.get(stream.id);
        if (mapped === 'screen' || mapped === 'camera') this.callbacks.onRemoteStream(mapped, null);
      };
    };
    pc.onconnectionstatechange = () => {
      const state = pc.connectionState;
      if (state === 'connected') {
        this.callbacks.onStatus('connected');
        this.startStats();
      } else if (state === 'connecting') {
        this.callbacks.onStatus('connecting');
      } else if (state === 'disconnected') {
        this.callbacks.onStatus('reconnecting');
      } else if (state === 'failed') {
        this.callbacks.onStatus('failed');
        if (this.isOfferer) {
          try {
            pc.restartIce();
          } catch {
            /* restart unsupported */
          }
        }
      } else if (state === 'closed') {
        this.callbacks.onStatus('closed');
      }
    };
    pc.ondatachannel = (event) => {
      if (this.isOfferer) return;
      this.attachChannel(event.channel);
    };
    return pc;
  }

  async start(): Promise<void> {
    if (!this.isOfferer) return;
    const pc = this.ensurePeer();
    this.callbacks.onStatus('connecting');
    if (!this.dc) {
      this.attachChannel(pc.createDataChannel('pc-data', { ordered: true }));
    }
    await this.negotiate();
  }

  private async negotiate(): Promise<void> {
    const pc = this.ensurePeer();
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      this.callbacks.onSignalOut({ kind: 'offer', sdp: pc.localDescription?.sdp });
    } catch (error) {
      this.callbacks.onNotice(`Negotiation failed: ${(error as Error).message}`, 'error');
      this.callbacks.onStatus('failed');
    }
  }

  async handleSignal(message: unknown): Promise<void> {
    const body = message as { kind?: string; sdp?: string; candidate?: RTCIceCandidateInit };
    if (!body || typeof body !== 'object') return;
    const pc = this.ensurePeer();

    if (body.kind === 'offer' && typeof body.sdp === 'string') {
      try {
        await pc.setRemoteDescription({ type: 'offer', sdp: body.sdp });
        this.hasRemoteDescription = true;
        await this.flushCandidates();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.callbacks.onSignalOut({ kind: 'answer', sdp: pc.localDescription?.sdp });
        this.callbacks.onStatus('connecting');
      } catch (error) {
        this.callbacks.onNotice(`Could not accept the media offer: ${(error as Error).message}`, 'error');
        this.callbacks.onStatus('failed');
      }
      return;
    }

    if (body.kind === 'answer' && typeof body.sdp === 'string') {
      try {
        if (pc.signalingState === 'have-local-offer') {
          await pc.setRemoteDescription({ type: 'answer', sdp: body.sdp });
          this.hasRemoteDescription = true;
          await this.flushCandidates();
        }
      } catch (error) {
        this.callbacks.onNotice(`Could not complete the handshake: ${(error as Error).message}`, 'error');
      }
      return;
    }

    if (body.kind === 'ice' && body.candidate) {
      if (!this.hasRemoteDescription) {
        this.pendingCandidates.push(body.candidate);
        return;
      }
      try {
        await pc.addIceCandidate(body.candidate);
      } catch {
        /* candidates can arrive after a renegotiation; safe to drop */
      }
      return;
    }

    if (body.kind === 'stream-map' && body.sdp) {
      try {
        const map = JSON.parse(body.sdp) as Record<string, 'screen' | 'camera' | 'mic'>;
        for (const [streamId, kind] of Object.entries(map)) {
          this.streamKinds.set(streamId, kind);
          this.inboundStreams.set(streamId, kind);
        }
      } catch {
        /* ignore malformed map */
      }
    }
  }

  private async flushCandidates(): Promise<void> {
    const queued = this.pendingCandidates;
    this.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await this.pc?.addIceCandidate(candidate);
      } catch {
        /* ignore */
      }
    }
  }

  private attachChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.bufferedAmountLowThreshold = 256 * 1024;
    channel.binaryType = 'arraybuffer';
    channel.onopen = () => {
      this.callbacks.onStatus('connected');
      this.sendControl({ t: 'ready' });
    };
    channel.onclose = () => {
      this.callbacks.onStatus(this.closed ? 'closed' : 'reconnecting');
    };
    channel.onmessage = (event) => this.onChannelMessage(event.data);
  }

  /* ───────────────────────── media ───────────────────────── */

  private async publish(kind: 'screen' | 'camera' | 'mic', stream: MediaStream): Promise<void> {
    const pc = this.ensurePeer();
    const track = stream.getTracks()[0];
    if (!track) return;
    if (kind === 'screen') {
      this.screenStream = stream;
      if (this.screenSender) await this.screenSender.replaceTrack(track);
      else this.screenSender = pc.addTrack(track, stream);
    } else if (kind === 'camera') {
      this.cameraStream = stream;
      if (this.cameraSender) await this.cameraSender.replaceTrack(track);
      else this.cameraSender = pc.addTrack(track, stream);
    } else {
      this.micStream = stream;
      if (this.micSender) await this.micSender.replaceTrack(track);
      else this.micSender = pc.addTrack(track, stream);
    }
    this.sendStreamMap();
    if (pc.signalingState === 'stable' && pc.connectionState === 'connected') {
      await this.negotiate();
    }
    this.emitMediaState();
  }

  private sendStreamMap(): void {
    const map: Record<string, 'screen' | 'camera' | 'mic'> = {};
    if (this.screenStream) map[this.screenStream.id] = 'screen';
    if (this.cameraStream) map[this.cameraStream.id] = 'camera';
    if (this.micStream) map[this.micStream.id] = 'mic';
    this.callbacks.onSignalOut({ kind: 'stream-map', sdp: JSON.stringify(map) });
  }

  async startScreen(preset: QualityPreset): Promise<MediaStream> {
    if (!navigator.mediaDevices || !('getDisplayMedia' in navigator.mediaDevices)) {
      throw new Error('This browser cannot capture a screen. Use Chrome, Edge or Safari on desktop.');
    }
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        height: { ideal: preset.height },
        width: { ideal: Math.round((preset.height * 16) / 9) },
        frameRate: { ideal: preset.frameRate, max: preset.frameRate },
      },
      audio: true,
    });
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack && 'contentHint' in videoTrack) {
      try {
        videoTrack.contentHint = preset.contentHint;
      } catch {
        /* not supported */
      }
    }
    videoTrack?.addEventListener('ended', () => {
      this.stopScreen();
      this.callbacks.onNotice('Screen sharing stopped on the host device.', 'warn');
    });
    await this.publish('screen', stream);
    return stream;
  }

  async applyScreenPreset(preset: QualityPreset): Promise<void> {
    const track = this.screenStream?.getVideoTracks()[0];
    if (!track) return;
    try {
      await track.applyConstraints({
        height: { ideal: preset.height },
        frameRate: { ideal: preset.frameRate, max: preset.frameRate },
      });
      const sender = this.screenSender;
      if (sender) {
        const params = sender.getParameters();
        if (params.encodings && params.encodings.length > 0) {
          params.encodings[0].maxBitrate = preset.maxBitrate;
          params.encodings[0].maxFramerate = preset.frameRate;
          await sender.setParameters(params);
        }
      }
    } catch {
      this.callbacks.onNotice('The browser refused the new video quality; keeping the current one.', 'warn');
    }
  }

  async startCamera(facing: 'user' | 'environment'): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access is not available in this browser.');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width: { ideal: 1280 }, height: { ideal: 720 } },
      audio: false,
    });
    const track = stream.getVideoTracks()[0];
    track?.addEventListener('ended', () => {
      this.stopCamera();
      this.callbacks.onNotice('Camera stopped on the host device.', 'warn');
    });
    await this.publish('camera', stream);
    return stream;
  }

  async startMicrophone(): Promise<MediaStream> {
    if (!navigator.mediaDevices?.getUserMedia) throw new Error('Microphone access is not available in this browser.');
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const track = stream.getAudioTracks()[0];
    if (track) track.enabled = true;
    track?.addEventListener('ended', () => {
      this.stopMicrophone();
      this.callbacks.onNotice('Microphone stopped on the host device.', 'warn');
    });
    await this.publish('mic', stream);
    return stream;
  }

  stopScreen(): void {
    this.stopStream(this.screenStream);
    this.screenStream = null;
    const sender = this.screenSender;
    this.screenSender = null;
    if (sender) {
      try {
        this.pc?.removeTrack(sender);
      } catch {
        /* ignore */
      }
      this.sendControl({ t: 'track-stop', kind: 'screen' });
    }
    this.emitMediaState();
    if (this.pc?.signalingState === 'stable' && this.pc.connectionState === 'connected') void this.negotiate();
  }

  stopCamera(): void {
    this.stopStream(this.cameraStream);
    this.cameraStream = null;
    const sender = this.cameraSender;
    this.cameraSender = null;
    if (sender) {
      try {
        this.pc?.removeTrack(sender);
      } catch {
        /* ignore */
      }
      this.sendControl({ t: 'track-stop', kind: 'camera' });
    }
    this.emitMediaState();
    if (this.pc?.signalingState === 'stable' && this.pc.connectionState === 'connected') void this.negotiate();
  }

  stopMicrophone(): void {
    this.stopStream(this.micStream);
    this.micStream = null;
    const sender = this.micSender;
    this.micSender = null;
    if (sender) {
      try {
        this.pc?.removeTrack(sender);
      } catch {
        /* ignore */
      }
      this.sendControl({ t: 'track-stop', kind: 'mic' });
    }
    this.emitMediaState();
    if (this.pc?.signalingState === 'stable' && this.pc.connectionState === 'connected') void this.negotiate();
  }

  private stopStream(stream: MediaStream | null): void {
    stream?.getTracks().forEach((track) => {
      try {
        track.stop();
      } catch {
        /* ignore */
      }
    });
  }

  setMuted(muted: boolean): void {
    this.micStream?.getAudioTracks().forEach((track) => {
      track.enabled = !muted;
    });
    this.emitMediaState();
    this.sendControl({ t: 'mic-state', muted });
  }

  toggleTrack(kind: 'screen' | 'camera' | 'mic', enabled: boolean): void {
    const stream = kind === 'screen' ? this.screenStream : kind === 'camera' ? this.cameraStream : this.micStream;
    stream?.getTracks().forEach((track) => {
      track.enabled = enabled;
    });
    this.emitMediaState();
  }

  mediaState(): MediaState {
    const screenTrack = this.screenStream?.getVideoTracks()[0] ?? null;
    const cameraTrack = this.cameraStream?.getVideoTracks()[0] ?? null;
    const micTrack = this.micStream?.getAudioTracks()[0] ?? null;
    const settings = screenTrack?.getSettings() ?? cameraTrack?.getSettings() ?? {};
    return {
      screen: Boolean(screenTrack),
      camera: Boolean(cameraTrack),
      microphone: Boolean(micTrack),
      muted: micTrack ? !micTrack.enabled : true,
      facing: (cameraTrack?.getSettings().facingMode as 'user' | 'environment' | undefined) ?? 'user',
      screenWidth: settings.width ?? null,
      screenHeight: settings.height ?? null,
    };
  }

  private emitMediaState(): void {
    this.callbacks.onMediaState(this.mediaState());
  }

  /* ───────────────────────── commands ───────────────────────── */

  sendCommand(command: RemoteCommand): void {
    this.sendControl({ t: 'command', command });
  }

  /* ───────────────────────── data channel ───────────────────────── */

  private sendControl(payload: Record<string, unknown>): boolean {
    if (this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(JSON.stringify(payload));
        return true;
      } catch {
        return false;
      }
    }
    return false;
  }

  private onChannelMessage(data: unknown): void {
    if (typeof data === 'string') {
      let body: Record<string, unknown>;
      try {
        body = JSON.parse(data);
      } catch {
        return;
      }
      this.handleControl(body);
      return;
    }
    if (data instanceof ArrayBuffer) this.handleChunk(data);
  }

  private handleControl(body: Record<string, unknown>): void {
    const type = String(body.t || '');
    switch (type) {
      case 'file-offer': {
        const meta: FileMeta = {
          id: String(body.id || '').slice(0, 8),
          name: String(body.name || 'file').slice(0, 160),
          size: Number(body.size) || 0,
          type: String(body.type || 'application/octet-stream').slice(0, 120),
        };
        if (!meta.id) return;
        this.callbacks.onFileOffer({ ...meta, direction: 'in' });
        return;
      }
      case 'file-accept': {
        const id = String(body.id || '');
        const transfer = this.outgoing.get(id);
        if (!transfer) return;
        transfer.accepted = true;
        void this.pump(transfer);
        return;
      }
      case 'file-reject': {
        const id = String(body.id || '');
        const transfer = this.outgoing.get(id);
        if (!transfer) return;
        this.outgoing.delete(id);
        this.callbacks.onFileFailed(id, 'The receiving device declined this file.');
        return;
      }
      case 'file-cancel': {
        const id = String(body.id || '');
        const transfer = this.outgoing.get(id);
        if (transfer) {
          transfer.cancelled = true;
          this.outgoing.delete(id);
        }
        this.incoming.delete(id);
        this.callbacks.onFileCancelled(id);
        return;
      }
      case 'file-end': {
        const id = String(body.id || '');
        this.finishIncoming(id);
        return;
      }
      case 'file-error': {
        const id = String(body.id || '');
        this.incoming.delete(id);
        this.callbacks.onFileFailed(id, String(body.message || 'The transfer failed.'));
        return;
      }
      case 'command': {
        const command = body.command as RemoteCommand;
        if (command && typeof command === 'object') this.callbacks.onRemoteCommand(command);
        return;
      }
      case 'track-stop': {
        const kind = String(body.kind || '');
        if (kind === 'screen' || kind === 'camera') this.callbacks.onRemoteStream(kind, null);
        return;
      }
      case 'mic-state': {
        return;
      }
      default:
        return;
    }
  }

  private handleChunk(buffer: ArrayBuffer): void {
    if (buffer.byteLength <= HEADER_SIZE) return;
    const view = new Uint8Array(buffer);
    let id = '';
    for (let i = 0; i < 8; i += 1) id += String.fromCharCode(view[i]);
    const transfer = this.incoming.get(id);
    if (!transfer) return;
    const payload = buffer.slice(HEADER_SIZE);
    transfer.parts.push(payload);
    transfer.received += payload.byteLength;
    transfer.chunks += 1;
    this.callbacks.onFileProgress(id, transfer.received, transfer.meta.size);
    if (transfer.received >= transfer.meta.size) this.finishIncoming(id);
  }

  private finishIncoming(id: string): void {
    const transfer = this.incoming.get(id);
    if (!transfer) return;
    this.incoming.delete(id);
    if (transfer.received < transfer.meta.size) {
      this.callbacks.onFileFailed(id, 'The transfer ended early — the file is incomplete.');
      return;
    }
    const blob = new Blob(transfer.parts, { type: transfer.meta.type });
    this.callbacks.onFileComplete(id, blob, transfer.meta);
  }

  offerFile(file: File): string | null {
    if (!this.dc || this.dc.readyState !== 'open') {
      this.callbacks.onNotice('The secure data channel is not open yet.', 'warn');
      return null;
    }
    const id = transferId();
    const meta: FileMeta = { id, name: file.name, size: file.size, type: file.type || 'application/octet-stream' };
    this.outgoing.set(id, { meta, file, cancelled: false, accepted: false });
    this.callbacks.onFileOffer({ ...meta, direction: 'out' });
    this.sendControl({ t: 'file-offer', id, name: meta.name, size: meta.size, type: meta.type });
    return id;
  }

  acceptFile(id: string): void {
    const offer = this.pendingIncoming.get(id);
    if (!offer) return;
    this.incoming.set(id, { meta: offer, parts: [], received: 0, chunks: 0, expectedChunks: 0 });
    this.pendingIncoming.delete(id);
    this.sendControl({ t: 'file-accept', id });
  }

  rejectFile(id: string): void {
    this.pendingIncoming.delete(id);
    this.sendControl({ t: 'file-reject', id });
  }

  registerIncoming(meta: FileMeta): void {
    this.pendingIncoming.set(meta.id, meta);
  }

  cancelFile(id: string): void {
    const transfer = this.outgoing.get(id);
    if (transfer) transfer.cancelled = true;
    this.outgoing.delete(id);
    this.incoming.delete(id);
    this.pendingIncoming.delete(id);
    this.sendControl({ t: 'file-cancel', id });
  }

  private waitForBuffer(): Promise<void> {
    const channel = this.dc;
    if (!channel || channel.readyState !== 'open') return Promise.resolve();
    if (channel.bufferedAmount < HIGH_WATER) return Promise.resolve();
    return new Promise((resolve) => {
      const done = () => {
        channel.removeEventListener('bufferedamountlow', done);
        resolve();
      };
      channel.addEventListener('bufferedamountlow', done);
      setTimeout(done, 1500);
    });
  }

  private async pump(transfer: OutgoingTransfer): Promise<void> {
    const { file, meta } = transfer;
    let offset = 0;
    let sent = 0;
    try {
      while (offset < file.size) {
        if (transfer.cancelled || !this.dc || this.dc.readyState !== 'open') {
          this.outgoing.delete(meta.id);
          this.callbacks.onFileFailed(meta.id, 'The connection closed before the file finished.');
          return;
        }
        await this.waitForBuffer();
        const slice = file.slice(offset, offset + CHUNK_SIZE);
        const chunk = await slice.arrayBuffer();
        const frame = new Uint8Array(HEADER_SIZE + chunk.byteLength);
        for (let i = 0; i < 8; i += 1) frame[i] = meta.id.charCodeAt(i) & 0xff;
        new DataView(frame.buffer).setUint32(8, offset / CHUNK_SIZE, true);
        frame.set(new Uint8Array(chunk), HEADER_SIZE);
        this.dc.send(frame.buffer);
        offset += chunk.byteLength;
        sent += chunk.byteLength;
        this.callbacks.onFileProgress(meta.id, sent, meta.size);
      }
      this.sendControl({ t: 'file-end', id: meta.id });
      this.outgoing.delete(meta.id);
    } catch (error) {
      this.outgoing.delete(meta.id);
      this.callbacks.onFileFailed(meta.id, `Transfer failed: ${(error as Error).message}`);
    }
  }

  /* ───────────────────────── stats ───────────────────────── */

  private startStats(): void {
    if (this.statsTimer !== null) return;
    this.statsTimer = window.setInterval(() => {
      void this.collectStats();
    }, 2000);
    void this.collectStats();
  }

  private async collectStats(): Promise<void> {
    const pc = this.pc;
    if (!pc) return;
    try {
      const report = await pc.getStats();
      let inboundVideo: RTCInboundRtpStreamStats | null = null;
      let pair: RTCIceCandidatePairStats | null = null;
      const candidates = new Map<string, { id: string; candidateType?: string }>();
      report.forEach((entry) => {
        if (entry.type === 'inbound-rtp' && (entry as RTCInboundRtpStreamStats).kind === 'video') {
          const video = entry as RTCInboundRtpStreamStats;
          if (!inboundVideo || (video.bytesReceived ?? 0) > (inboundVideo.bytesReceived ?? 0)) inboundVideo = video;
        }
        if (entry.type === 'candidate-pair') {
          const candidatePair = entry as RTCIceCandidatePairStats;
          const nominated = (candidatePair as RTCIceCandidatePairStats & { selected?: boolean });
          if (candidatePair.state === 'succeeded' && (nominated.nominated || nominated.selected)) {
            pair = candidatePair;
          }
        }
        if (entry.type === 'local-candidate' || entry.type === 'remote-candidate') {
          candidates.set(entry.id, entry as unknown as { id: string; candidateType?: string });
        }
      });

      const now = Date.now();
      const bytes = (inboundVideo as RTCInboundRtpStreamStats | null)?.bytesReceived ?? 0;
      let bitrate: number | null = null;
      if (this.lastBytesAt > 0 && now > this.lastBytesAt && bytes >= this.lastBytes) {
        bitrate = Math.round(((bytes - this.lastBytes) * 8000) / (now - this.lastBytesAt));
      }
      this.lastBytes = bytes;
      this.lastBytesAt = now;

      const selectedPair = pair as RTCIceCandidatePairStats | null;
      const local = selectedPair ? candidates.get(selectedPair.localCandidateId) : undefined;
      const remote = selectedPair ? candidates.get(selectedPair.remoteCandidateId) : undefined;
      const transport =
        local?.candidateType === 'relay' || remote?.candidateType === 'relay'
          ? 'relay'
          : selectedPair
            ? 'direct'
            : 'unknown';

      const video = inboundVideo as RTCInboundRtpStreamStats | null;
      this.stats = {
        rttMs:
          selectedPair && typeof selectedPair.currentRoundTripTime === 'number'
            ? Math.round(selectedPair.currentRoundTripTime * 1000)
            : null,
        bitrateBps: bitrate,
        fps: video?.framesPerSecond ?? null,
        packetsLost: video?.packetsLost ?? 0,
        jitterMs: typeof video?.jitter === 'number' ? Math.round(video.jitter * 1000) : null,
        width: video?.frameWidth ?? null,
        height: video?.frameHeight ?? null,
        transport,
        available: true,
      };
      this.callbacks.onStats(this.stats);
    } catch {
      /* getStats can fail while renegotiating */
    }
  }

  destroy(): void {
    this.closed = true;
    if (this.statsTimer !== null) {
      window.clearInterval(this.statsTimer);
      this.statsTimer = null;
    }
    this.stopStream(this.screenStream);
    this.stopStream(this.cameraStream);
    this.stopStream(this.micStream);
    this.screenStream = null;
    this.cameraStream = null;
    this.micStream = null;
    try {
      this.dc?.close();
    } catch {
      /* ignore */
    }
    try {
      this.pc?.close();
    } catch {
      /* ignore */
    }
    this.dc = null;
    this.pc = null;
    this.incoming.clear();
    this.outgoing.clear();
    this.pendingIncoming.clear();
  }
}
