import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  Expand,
  Info,
  Mic,
  MicOff,
  MonitorOff,
  MonitorSmartphone,
  RefreshCw,
  SwitchCamera,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useConnect } from '../../state/ConnectContext';
import { QUALITY_PRESETS, type Quality } from '../../lib/types';
import { Badge, EmptyState, GlassCard, SectionLabel, Stat, cx } from '../ui';

function useStream(stream: MediaStream | null) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => undefined);
    return () => {
      if (video.srcObject === stream) video.srcObject = null;
    };
  }, [stream]);
  return ref;
}

export function ScreenPanel() {
  const { permissions, remoteScreen, media, role, startScreenShare, stopScreenShare, setQuality, quality, stats, status } =
    useConnect();
  const videoRef = useStream(remoteScreen);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showStats, setShowStats] = useState(true);
  const allowed = permissions.includes('screen');
  const isHost = role === 'host';

  const requestShare = async () => {
    setBusy(true);
    setError(null);
    try {
      await startScreenShare();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setError(
        name === 'NotAllowedError'
          ? 'Screen capture was cancelled or blocked. The browser requires a direct tap and a source selection.'
          : name === 'NotSupportedError' || !navigator.mediaDevices?.getDisplayMedia
            ? 'This browser does not support screen capture. Mobile Safari and most Android browsers cannot share a screen from a web page.'
            : 'Screen capture could not start on this device.',
      );
    } finally {
      setBusy(false);
    }
  };

  const fullscreen = () => {
    const video = videoRef.current;
    if (!video) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void video.requestFullscreen?.().catch(() => undefined);
  };

  return (
    <GlassCard className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionLabel icon={<MonitorSmartphone className="h-3.5 w-3.5 text-electric-400" />}>Remote screen</SectionLabel>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={remoteScreen ? 'live' : allowed ? 'info' : 'idle'} dot={Boolean(remoteScreen)}>
            {remoteScreen ? 'Streaming' : allowed ? 'Ready' : 'Not granted'}
          </Badge>
          {remoteScreen && stats.width && (
            <Badge tone="violet">
              {stats.width}×{stats.height}
            </Badge>
          )}
          {remoteScreen && (
            <Badge tone="info">{QUALITY_PRESETS[quality].label}</Badge>
          )}
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black/70">
        {remoteScreen ? (
          <>
            <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-contain" />
            {showStats && (
              <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-center gap-1.5">
                <span className="rounded-md bg-black/60 px-2 py-0.5 text-[0.6rem] font-medium text-white/90 backdrop-blur">
                  {stats.fps ? `${stats.fps} fps` : 'measuring'}
                </span>
                <span className="rounded-md bg-black/60 px-2 py-0.5 text-[0.6rem] font-medium text-white/90 backdrop-blur">
                  {stats.rttMs !== null ? `${stats.rttMs} ms RTT` : 'RTT —'}
                </span>
                <span className="rounded-md bg-black/60 px-2 py-0.5 text-[0.6rem] font-medium text-white/90 backdrop-blur">
                  {stats.transport === 'relay' ? 'TURN relay' : stats.transport === 'direct' ? 'Direct P2P' : 'Path unknown'}
                </span>
              </div>
            )}
            <div className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-2">
              <button type="button" onClick={() => setShowStats((prev) => !prev)} className="rounded-md bg-black/60 px-2 py-1 text-[0.62rem] text-white/90 backdrop-blur">
                {showStats ? 'Hide stats' : 'Show stats'}
              </button>
              <button type="button" onClick={fullscreen} className="rounded-md bg-black/60 px-2 py-1 text-[0.62rem] text-white/90 backdrop-blur">
                <Expand className="mr-1 inline h-3 w-3" /> Fullscreen
              </button>
            </div>
          </>
        ) : (
          <div className="grid h-full place-items-center p-6">
            {!allowed ? (
              <EmptyState
                icon={<MonitorOff className="h-7 w-7" />}
                title="Screen access was not granted"
                detail="The host decides which permissions are shared. Ask the host to start a new session and grant screen sharing."
              />
            ) : isHost && media.screen ? (
              <div className="text-center">
                <div className="mx-auto grid h-12 w-12 place-items-center rounded-xl border border-mint/30 bg-mint/10 text-mint">
                  <MonitorSmartphone className="h-6 w-6" />
                </div>
                <div className="mt-3 text-sm font-semibold text-strong">Your screen is being shared</div>
                <p className="mt-1 text-xs text-muted">
                  {media.screenWidth}×{media.screenHeight} · {QUALITY_PRESETS[quality].detail}
                </p>
                <button type="button" onClick={stopScreenShare} className="btn btn-danger mt-3 px-4 py-2 text-xs">
                  <MonitorOff className="h-3.5 w-3.5" /> Stop sharing
                </button>
              </div>
            ) : isHost ? (
              <div className="text-center">
                <MonitorSmartphone className="mx-auto h-7 w-7 text-electric-400" />
                <div className="mt-2 text-sm font-semibold text-strong">Share this device screen</div>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted">
                  Your browser will ask which surface to share. Keep the system sharing indicator visible — stopping it there
                  also stops the stream.
                </p>
                <button type="button" onClick={requestShare} disabled={busy} className="btn btn-primary mt-3 px-4 py-2 text-xs">
                  <MonitorSmartphone className="h-3.5 w-3.5" /> {busy ? 'Opening picker…' : 'Start screen share'}
                </button>
              </div>
            ) : (
              <div className="text-center">
                <RefreshCw className="mx-auto h-6 w-6 animate-spin text-electric-400" />
                <div className="mt-3 text-sm font-semibold text-strong">Waiting for the host to share</div>
                <p className="mt-1 max-w-xs text-xs text-muted">
                  The host starts screen capture from their own dashboard. It appears here automatically.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {error && <p className="mt-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[0.68rem] text-amber">{error}</p>}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-line bg-white/[0.03] p-1">
          {(Object.keys(QUALITY_PRESETS) as Quality[]).map((preset) => (
            <button
              key={preset}
              type="button"
              onClick={() => setQuality(preset)}
              className={cx(
                'rounded-md px-2.5 py-1 text-[0.65rem] font-semibold transition',
                quality === preset ? 'bg-gradient-to-r from-electric/35 to-violet/35 text-strong' : 'text-muted hover:text-strong',
              )}
              title={QUALITY_PRESETS[preset].detail}
            >
              {QUALITY_PRESETS[preset].label}
            </button>
          ))}
        </div>
        {isHost && media.screen && (
          <button type="button" onClick={stopScreenShare} className="btn btn-ghost px-3 py-1.5 text-[0.68rem]">
            <MonitorOff className="h-3.5 w-3.5" /> Stop
          </button>
        )}
        <span className="ml-auto text-[0.62rem] text-muted">
          {status === 'connected' ? `Quality ${QUALITY_PRESETS[quality].detail}` : 'Link not ready'}
        </span>
      </div>
    </GlassCard>
  );
}

export function CameraPanel() {
  const { permissions, remoteCamera, media, role, startCamera, stopCamera, switchCamera } = useConnect();
  const videoRef = useStream(remoteCamera);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const allowed = permissions.includes('camera');
  const isHost = role === 'host';

  const run = async (action: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      setError(
        name === 'NotAllowedError'
          ? 'Camera permission was denied. Allow it in the browser site settings, then try again.'
          : name === 'NotFoundError'
            ? 'No camera is available on this device.'
            : name === 'NotReadableError'
              ? 'The camera is busy in another app. Close it and retry.'
              : fallback,
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassCard className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionLabel icon={<Camera className="h-3.5 w-3.5 text-violet-400" />}>Remote camera</SectionLabel>
        <div className="flex items-center gap-2">
          <Badge tone={remoteCamera ? 'live' : allowed ? 'info' : 'idle'} dot={Boolean(remoteCamera)}>
            {remoteCamera ? 'Live' : allowed ? 'Standby' : 'Not granted'}
          </Badge>
          {remoteCamera && <Badge tone="violet">{media.facing === 'user' ? 'Front' : 'Rear'}</Badge>}
        </div>
      </div>

      <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-line bg-black/70">
        {remoteCamera ? (
          <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
        ) : (
          <div className="grid h-full place-items-center p-6">
            {!allowed ? (
              <EmptyState
                icon={<CameraOff className="h-7 w-7" />}
                title="Camera access was not granted"
                detail="Camera capture is opt-in per session. The host can grant it when approving, or start a new session."
              />
            ) : isHost ? (
              <div className="text-center">
                <Camera className="mx-auto h-7 w-7 text-violet-400" />
                <div className="mt-2 text-sm font-semibold text-strong">Stream this camera</div>
                <p className="mx-auto mt-1 max-w-xs text-xs leading-relaxed text-muted">
                  Your browser shows a camera permission prompt. The stream stops the moment you tap stop.
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => run(() => startCamera('environment'), 'The rear camera could not start.')}
                    disabled={busy}
                    className="btn btn-primary px-4 py-2 text-xs"
                  >
                    <Camera className="h-3.5 w-3.5" /> Rear camera
                  </button>
                  <button
                    type="button"
                    onClick={() => run(() => startCamera('user'), 'The front camera could not start.')}
                    disabled={busy}
                    className="btn btn-ghost px-4 py-2 text-xs"
                  >
                    <Camera className="h-3.5 w-3.5" /> Front camera
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center">
                <CameraOff className="mx-auto h-7 w-7 text-muted" />
                <div className="mt-2 text-sm font-semibold text-strong">Camera is off</div>
                <p className="mt-1 text-xs text-muted">The host controls camera capture and can switch lenses at any time.</p>
              </div>
            )}
          </div>
        )}
        {isHost && remoteCamera && (
          <div className="absolute inset-x-2 bottom-2 flex justify-center gap-2">
            <button
              type="button"
              onClick={() => run(switchCamera, 'Could not switch camera.')}
              disabled={busy}
              className="rounded-md bg-black/60 px-2.5 py-1 text-[0.62rem] text-white/90 backdrop-blur"
            >
              <SwitchCamera className="mr-1 inline h-3 w-3" /> Switch
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="rounded-md bg-black/60 px-2.5 py-1 text-[0.62rem] text-white/90 backdrop-blur"
            >
              <CameraOff className="mr-1 inline h-3 w-3" /> Turn off
            </button>
          </div>
        )}
      </div>

      {error && <p className="mt-2 rounded-lg border border-amber/30 bg-amber/10 px-3 py-2 text-[0.68rem] text-amber">{error}</p>}
      <p className="mt-2 flex items-center gap-1.5 text-[0.62rem] text-muted">
        <Info className="h-3 w-3" /> Some browsers only expose a rear camera on HTTPS pages; switching lenses may be
        unavailable on desktop.
      </p>
    </GlassCard>
  );
}

export function AudioCard() {
  const { permissions, media, role, startMicrophone, stopMicrophone, setMuted, stats } = useConnect();
  const allowed = permissions.includes('microphone');
  const [error, setError] = useState<string | null>(null);
  const isHost = role === 'host';

  return (
    <GlassCard className="p-4">
      <div className="flex items-center justify-between">
        <SectionLabel icon={<Mic className="h-3.5 w-3.5 text-mint" />}>Audio link</SectionLabel>
        <Badge tone={media.microphone ? (media.muted ? 'warn' : 'live') : allowed ? 'info' : 'idle'} dot={media.microphone && !media.muted}>
          {media.microphone ? (media.muted ? 'Muted' : 'Transmitting') : allowed ? 'Ready' : 'Not granted'}
        </Badge>
      </div>

      <div className="mt-3 flex items-center gap-2">
        {isHost ? (
          media.microphone ? (
            <>
              <button type="button" onClick={() => setMuted(!media.muted)} className="btn btn-ghost flex-1 py-2 text-xs">
                {media.muted ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
                {media.muted ? 'Unmute' : 'Mute'}
              </button>
              <button type="button" onClick={stopMicrophone} className="btn btn-ghost px-3 py-2 text-xs">
                Stop
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={!allowed}
              onClick={async () => {
                try {
                  await startMicrophone();
                } catch {
                  setError('Microphone permission was denied or no input device was found.');
                }
              }}
              className="btn btn-primary w-full py-2 text-xs"
            >
              <Mic className="h-3.5 w-3.5" /> Start microphone
            </button>
          )
        ) : (
          <button
            type="button"
            onClick={() => setMuted(!media.muted)}
            className="btn btn-ghost w-full py-2 text-xs"
            disabled={!allowed}
          >
            {media.muted ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
            {media.muted ? 'Unmute my microphone' : 'Mute my microphone'}
          </button>
        )}
      </div>

      {error && <p className="mt-2 text-[0.65rem] text-amber">{error}</p>}

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Mic" value={media.microphone ? (media.muted ? 'Muted' : 'Live') : 'Off'} />
        <Stat label="Jitter" value={stats.jitterMs !== null ? `${stats.jitterMs} ms` : '—'} hint="from RTC stats" />
      </div>
      <p className="mt-2 text-[0.6rem] leading-relaxed text-muted">
        Remote audio plays automatically where autoplay is permitted. On iOS, tap the page once if sound stays silent.
      </p>
    </GlassCard>
  );
}
