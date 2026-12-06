import { useEffect, useState, type ReactNode } from 'react';

export function cx(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ');
}

export function GlassCard({
  children,
  className,
  glow,
}: {
  children: ReactNode;
  className?: string;
  glow?: 'blue' | 'violet' | 'none';
}) {
  return (
    <div
      className={cx(
        'glass relative overflow-hidden rounded-2xl',
        glow === 'blue' && 'shadow-[0_0_0_1px_rgba(96,140,255,0.18),0_24px_70px_-40px_rgba(47,107,255,0.8)]',
        glow === 'violet' && 'shadow-[0_0_0_1px_rgba(167,139,250,0.18),0_24px_70px_-40px_rgba(139,92,246,0.8)]',
        className,
      )}
    >
      {children}
    </div>
  );
}

export function SectionLabel({ children, icon }: { children: ReactNode; icon?: ReactNode }) {
  return (
    <div className="flex items-center gap-2 text-[0.68rem] font-semibold uppercase tracking-[0.16em] text-muted">
      {icon}
      {children}
    </div>
  );
}

const TONES: Record<string, string> = {
  idle: 'bg-white/10 text-muted',
  live: 'bg-mint/15 text-mint',
  warn: 'bg-amber/15 text-amber',
  danger: 'bg-rose/15 text-rose',
  info: 'bg-electric/15 text-electric-400',
  violet: 'bg-violet/15 text-violet-400',
};

export function Badge({
  children,
  tone = 'idle',
  dot,
}: {
  children: ReactNode;
  tone?: keyof typeof TONES | string;
  dot?: boolean;
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[0.68rem] font-semibold tracking-wide',
        TONES[tone] ?? TONES.idle,
      )}
    >
      {dot && <span className="relative flex h-1.5 w-1.5"><span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-current opacity-70" /><span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-current" /></span>}
      {children}
    </span>
  );
}

export function Stat({ label, value, hint, icon }: { label: string; value: ReactNode; hint?: string; icon?: ReactNode }) {
  return (
    <div className="rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
      <div className="flex items-center gap-1 text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-muted">
        {icon}
        {label}
      </div>
      <div className="mt-1 truncate text-sm font-semibold text-strong">{value}</div>
      {hint && <div className="mt-0.5 truncate text-[0.65rem] text-muted">{hint}</div>}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cx(
        'relative h-6 w-11 shrink-0 rounded-full border transition-colors duration-200',
        checked ? 'border-electric/60 bg-gradient-to-r from-electric to-violet' : 'border-line bg-white/10',
        disabled && 'opacity-40',
      )}
    >
      <span
        className={cx(
          'absolute top-0.5 h-4.5 w-4.5 rounded-full bg-white shadow transition-transform duration-200',
          checked ? 'translate-x-[1.35rem]' : 'translate-x-0.5',
        )}
        style={{ height: '1.125rem', width: '1.125rem' }}
      />
    </button>
  );
}

export function Progress({ value, tone = 'blue' }: { value: number; tone?: 'blue' | 'mint' | 'rose' }) {
  return (
    <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
      <div
        className={cx(
          'h-full rounded-full transition-[width] duration-200',
          tone === 'blue' && 'bg-gradient-to-r from-electric via-violet to-cyan',
          tone === 'mint' && 'bg-mint',
          tone === 'rose' && 'bg-rose',
        )}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

export function Modal({
  open,
  onClose,
  children,
  title,
  subtitle,
  maxWidth = 'max-w-2xl',
}: {
  open: boolean;
  onClose?: () => void;
  children: ReactNode;
  title: string;
  subtitle?: string;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-0 backdrop-blur-md sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-label={title}>
      <div className={cx('glass-strong w-full animate-[fade-up_0.28s_ease-out] rounded-t-3xl sm:rounded-3xl', maxWidth)}>
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-strong">{title}</h2>
            {subtitle && <p className="mt-1 text-xs text-muted">{subtitle}</p>}
          </div>
          {onClose && (
            <button type="button" onClick={onClose} className="btn btn-ghost px-2.5 py-1.5 text-xs" aria-label="Close">
              Close
            </button>
          )}
        </div>
        <div className="max-h-[78vh] overflow-y-auto scroll-thin px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), 1600);
    return () => window.clearTimeout(timer);
  }, [copied]);

  return (
    <button
      type="button"
      className="btn btn-ghost px-3 py-1.5 text-xs"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
        } catch {
          const area = document.createElement('textarea');
          area.value = value;
          document.body.appendChild(area);
          area.select();
          document.execCommand('copy');
          area.remove();
        }
        setCopied(true);
      }}
    >
      {copied ? 'Copied' : label}
    </button>
  );
}

export function EmptyState({ icon, title, detail }: { icon: ReactNode; title: string; detail: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-line px-4 py-10 text-center">
      <div className="text-electric-400/70">{icon}</div>
      <div className="text-sm font-semibold text-strong">{title}</div>
      <p className="max-w-sm text-xs leading-relaxed text-muted">{detail}</p>
    </div>
  );
}
