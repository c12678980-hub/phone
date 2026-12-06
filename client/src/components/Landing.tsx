import { motion } from 'framer-motion';
import {
  ArrowRight,
  Camera,
  Check,
  FileUp,
  Fingerprint,
  Gauge,
  Lock,
  Mic,
  MonitorSmartphone,
  QrCode,
  ScanLine,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Timer,
  Wifi,
  Zap,
} from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { Badge, GlassCard, SectionLabel } from './ui';

const FEATURES = [
  {
    icon: MonitorSmartphone,
    title: 'Live screen sharing',
    text: 'WebRTC screen streaming with fullscreen viewing, four quality presets and live latency readout.',
  },
  {
    icon: Camera,
    title: 'Remote camera',
    text: 'Front or rear camera on demand, after the host approves. Camera-off is always one tap away.',
  },
  {
    icon: Mic,
    title: 'Two-way audio',
    text: 'Microphone streaming with instant mute, unmute and visible microphone status on both devices.',
  },
  {
    icon: FileUp,
    title: 'Real file transfer',
    text: 'Chunked peer-to-peer transfer over the encrypted data channel. The receiver accepts every file.',
  },
  {
    icon: Fingerprint,
    title: 'Consent by design',
    text: 'Explicit approval per permission, live revocation panel and a persistent connection indicator.',
  },
  {
    icon: Gauge,
    title: 'Network diagnostics',
    text: 'ICE path, round-trip latency, jitter, bitrate and packet loss measured from real RTC stats.',
  },
];

const STEPS = [
  { n: '01', title: 'Host creates a session', text: 'A single-use token, an animated QR code and a six-digit code, valid for five minutes.' },
  { n: '02', title: 'Controller joins', text: 'Scan the QR with the camera or type the code. The request travels over the encrypted signaling socket.' },
  { n: '03', title: 'Host approves', text: 'Every requested permission is listed with its risk. Nothing starts until the host says yes.' },
  { n: '04', title: 'Direct encrypted link', text: 'WebRTC negotiates a DTLS-SRTP peer connection. Media and files never pass through the server.' },
];

export function Landing({ onHost, onJoin }: { onHost: () => void; onJoin: () => void }) {
  const { trusted, history, turnAvailable, cloudEnabled } = useConnect();

  return (
    <div className="mx-auto max-w-7xl px-4 pb-20 pt-10 sm:px-6 sm:pt-16">
      <section className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr]">
        <motion.div initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}>
          <div className="mb-5 flex flex-wrap items-center gap-2">
            <Badge tone="info" dot>
              Secure WebRTC pairing
            </Badge>
            <Badge tone={turnAvailable ? 'violet' : 'idle'}>
              <ShieldCheck className="h-3 w-3" /> {turnAvailable ? 'TURN relay available' : 'STUN + direct P2P'}
            </Badge>
            {cloudEnabled && <Badge tone="live">Cloud history on</Badge>}
          </div>

          <h1 className="font-display text-4xl font-bold leading-[1.05] tracking-tight text-strong sm:text-5xl lg:text-6xl">
            Two devices.
            <br />
            <span className="brand-text">One secure connection.</span>
          </h1>

          <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted sm:text-base">
            PHONE CONNECT links two phones across different Wi-Fi networks or mobile data. Share a screen, open a camera,
            talk, and move files — but only after the host device explicitly approves each capability.
          </p>

          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <button type="button" onClick={onHost} className="btn btn-primary group h-12 px-6 text-[0.95rem]">
              <QrCode className="h-5 w-5" />
              Host this device
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </button>
            <button type="button" onClick={onJoin} className="btn btn-ghost h-12 px-6 text-[0.95rem]">
              <ScanLine className="h-5 w-5" />
              Connect to a device
            </button>
          </div>

          <div className="mt-8 grid grid-cols-3 gap-3 text-center sm:max-w-md">
            <div className="rounded-xl border border-line bg-white/[0.03] px-2 py-2.5">
              <div className="font-display text-lg font-bold text-strong">{trusted.length}</div>
              <div className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Authorized</div>
            </div>
            <div className="rounded-xl border border-line bg-white/[0.03] px-2 py-2.5">
              <div className="font-display text-lg font-bold text-strong">{history.length}</div>
              <div className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Sessions</div>
            </div>
            <div className="rounded-xl border border-line bg-white/[0.03] px-2 py-2.5">
              <div className="font-display text-lg font-bold text-strong">P2P</div>
              <div className="text-[0.62rem] uppercase tracking-[0.14em] text-muted">Transport</div>
            </div>
          </div>
        </motion.div>

        <motion.div
          initial={{ opacity: 0, scale: 0.96 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.7, delay: 0.1 }}
          className="relative"
        >
          <GlassCard glow="blue" className="p-5 sm:p-7">
            <div className="flex items-center justify-between">
              <SectionLabel icon={<Zap className="h-3.5 w-3.5 text-electric-400" />}>Live handshake</SectionLabel>
              <Badge tone="live" dot>
                Encrypted
              </Badge>
            </div>

            <div className="relative mt-6 flex items-center justify-between gap-2">
              <DeviceTile icon={<Smartphone className="h-6 w-6" />} label="Phone A" caption="Host · approves" tone="blue" />
              <div className="relative flex-1">
                <div className="h-px w-full bg-gradient-to-r from-electric/10 via-electric/70 to-violet/70" />
                <div className="absolute inset-x-0 -top-1.5 flex justify-between">
                  {[0, 1, 2].map((i) => (
                    <span
                      key={i}
                      className="h-1.5 w-1.5 animate-[pulse-ring_2.6s_ease-out_infinite] rounded-full bg-cyan"
                      style={{ animationDelay: `${i * 0.6}s` }}
                    />
                  ))}
                </div>
                <div className="mt-3 text-center text-[0.6rem] uppercase tracking-[0.2em] text-muted">DTLS-SRTP</div>
              </div>
              <DeviceTile icon={<Smartphone className="h-6 w-6" />} label="Phone B" caption="Controller" tone="violet" />
            </div>

            <div className="mt-6 space-y-2.5">
              {[
                { icon: Lock, text: 'Single-use pairing token · 5 min TTL', done: true },
                { icon: Fingerprint, text: 'Host approves each permission', done: true },
                { icon: Wifi, text: 'Works across networks with TURN', done: turnAvailable },
              ].map((row) => (
                <div key={row.text} className="flex items-center gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
                  <row.icon className="h-4 w-4 text-electric-400" />
                  <span className="flex-1 text-xs text-strong">{row.text}</span>
                  {row.done ? (
                    <Check className="h-4 w-4 text-mint" />
                  ) : (
                    <span className="text-[0.6rem] uppercase tracking-wider text-muted">optional</span>
                  )}
                </div>
              ))}
            </div>

            <div className="mt-5 flex items-center justify-between rounded-xl border border-line bg-gradient-to-r from-electric/10 via-violet/10 to-cyan/10 px-3 py-2.5">
              <div className="flex items-center gap-2 text-[0.7rem] text-muted">
                <Timer className="h-3.5 w-3.5" /> Session auto-closes after 60 min
              </div>
              <Sparkles className="h-4 w-4 text-violet-400" />
            </div>
          </GlassCard>
        </motion.div>
      </section>

      <section className="mt-16 sm:mt-24">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <SectionLabel>Capabilities</SectionLabel>
            <h2 className="mt-2 font-display text-2xl font-bold text-strong sm:text-3xl">Built on browser APIs, not promises</h2>
          </div>
          <p className="max-w-md text-xs leading-relaxed text-muted">
            Every capability below is negotiated live and reported honestly. If your browser or operating system cannot
            support something, the interface says so instead of faking it.
          </p>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature, index) => (
            <motion.div
              key={feature.title}
              initial={{ opacity: 0, y: 14 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{ duration: 0.4, delay: index * 0.04 }}
            >
              <GlassCard className="group h-full p-5 transition-transform duration-300 hover:-translate-y-1">
                <div className="mb-3 grid h-10 w-10 place-items-center rounded-xl border border-electric/30 bg-electric/10 text-electric-400 transition-colors group-hover:bg-electric/20">
                  <feature.icon className="h-5 w-5" />
                </div>
                <h3 className="text-sm font-semibold text-strong">{feature.title}</h3>
                <p className="mt-1.5 text-xs leading-relaxed text-muted">{feature.text}</p>
              </GlassCard>
            </motion.div>
          ))}
        </div>
      </section>

      <section className="mt-16 sm:mt-24">
        <SectionLabel>How it works</SectionLabel>
        <h2 className="mt-2 font-display text-2xl font-bold text-strong sm:text-3xl">Four steps, zero accounts</h2>
        <div className="mt-6 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {STEPS.map((step) => (
            <GlassCard key={step.n} className="p-5">
              <div className="font-display text-2xl font-bold text-transparent [background:linear-gradient(120deg,#7ea6ff,#b18cff)] [background-clip:text]">
                {step.n}
              </div>
              <h3 className="mt-2 text-sm font-semibold text-strong">{step.title}</h3>
              <p className="mt-1.5 text-xs leading-relaxed text-muted">{step.text}</p>
            </GlassCard>
          ))}
        </div>
      </section>

      <section className="mt-16 sm:mt-24">
        <GlassCard glow="violet" className="overflow-hidden p-6 sm:p-8">
          <div className="grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
            <div>
              <Badge tone="warn">
                <ShieldCheck className="h-3 w-3" /> Honest scope
              </Badge>
              <h2 className="mt-3 font-display text-xl font-bold text-strong sm:text-2xl">
                A website cannot take over an entire phone
              </h2>
              <p className="mt-2 text-xs leading-relaxed text-muted sm:text-sm">
                Full-device control of Android or iOS needs a separately installed native app with accessibility
                permissions and OS-level consent. PHONE CONNECT implements only what browsers allow: screen capture,
                camera, microphone, file transfer and browser-level remote actions. Screen capture on mobile Safari and
                several Android browsers is unavailable by design.
              </p>
            </div>
            <div className="grid gap-2 text-xs">
              {[
                'No hidden camera or microphone activation — every capture needs a browser prompt',
                'The host can revoke any permission mid-session',
                'Either device can disconnect instantly, and the session dies with it',
                'Files are streamed peer-to-peer and never stored on the server',
              ].map((line) => (
                <div key={line} className="flex items-start gap-2 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
                  <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
                  <span className="text-muted">{line}</span>
                </div>
              ))}
            </div>
          </div>
        </GlassCard>
      </section>

      <footer className="mt-14 flex flex-col items-center gap-2 border-t border-line pt-6 text-center text-[0.7rem] text-muted">
        <div className="font-display tracking-[0.18em] text-strong">PHONE CONNECT</div>
        <p>Two devices. One secure connection. · WebRTC media never touches the signaling server.</p>
      </footer>
    </div>
  );
}

function DeviceTile({
  icon,
  label,
  caption,
  tone,
}: {
  icon: React.ReactNode;
  label: string;
  caption: string;
  tone: 'blue' | 'violet';
}) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div
        className={
          tone === 'blue'
            ? 'relative grid h-16 w-14 place-items-center rounded-2xl border border-electric/40 bg-gradient-to-b from-electric/25 to-electric/5 text-electric-400 shadow-[0_16px_40px_-24px_rgba(47,107,255,0.9)]'
            : 'relative grid h-16 w-14 place-items-center rounded-2xl border border-violet/40 bg-gradient-to-b from-violet/25 to-violet/5 text-violet-400 shadow-[0_16px_40px_-24px_rgba(139,92,246,0.9)]'
        }
      >
        {icon}
        <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-mint" />
      </div>
      <div className="text-[0.68rem] font-semibold text-strong">{label}</div>
      <div className="text-[0.58rem] uppercase tracking-[0.14em] text-muted">{caption}</div>
    </div>
  );
}
