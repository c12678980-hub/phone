import { useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Check,
  FileArchive,
  FileText,
  FileUp,
  Image as ImageIcon,
  Paperclip,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import { useConnect } from '../../state/ConnectContext';
import type { TransferItem } from '../../lib/types';
import { Badge, EmptyState, GlassCard, Progress, SectionLabel, cx } from '../ui';

function formatBytes(bytes: number): string {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const index = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** index).toFixed(index === 0 ? 0 : 1)} ${units[index]}`;
}

function formatSpeed(bps: number | null): string {
  if (!bps) return '—';
  return `${formatBytes(bps)}/s`;
}

function iconFor(mime: string) {
  if (mime.startsWith('image/')) return <ImageIcon className="h-4 w-4" />;
  if (mime.startsWith('video/')) return <FileArchive className="h-4 w-4" />;
  return <FileText className="h-4 w-4" />;
}

function statusTone(item: TransferItem) {
  if (item.status === 'complete') return 'mint' as const;
  if (item.status === 'failed' || item.status === 'rejected') return 'rose' as const;
  if (item.status === 'awaiting') return 'amber' as const;
  return 'electric' as const;
}

export function FilesPanel() {
  const { permissions, sendFile, transfers, acceptTransfer, rejectTransfer, cancelTransfer, clearTransfers, maxFileBytes, status } =
    useConnect();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const allowed = permissions.includes('files');

  const pendingIncoming = useMemo(() => transfers.filter((item) => item.direction === 'in' && item.status === 'awaiting'), [transfers]);
  const active = useMemo(() => transfers.filter((item) => !(item.direction === 'in' && item.status === 'awaiting')), [transfers]);

  const pick = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    sendFile(files);
    if (inputRef.current) inputRef.current.value = '';
  };

  return (
    <GlassCard className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <SectionLabel icon={<Paperclip className="h-3.5 w-3.5 text-cyan" />}>File transfer</SectionLabel>
        <div className="flex items-center gap-2">
          <Badge tone={allowed ? 'info' : 'idle'}>{allowed ? `Max ${formatBytes(maxFileBytes)}` : 'Not granted'}</Badge>
          {transfers.length > 0 && (
            <button type="button" onClick={clearTransfers} className="btn btn-ghost px-2 py-1 text-[0.62rem]">
              <Trash2 className="h-3 w-3" /> Clear
            </button>
          )}
        </div>
      </div>

      {!allowed ? (
        <EmptyState
          icon={<ShieldAlert className="h-7 w-7" />}
          title="File transfer was not granted"
          detail="The host must grant the file permission before any transfer can be requested. Files are never stored on the server."
        />
      ) : (
        <>
          <div
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(event) => {
              event.preventDefault();
              setDragging(false);
              pick(event.dataTransfer.files);
            }}
            className={cx(
              'rounded-xl border border-dashed px-4 py-6 text-center transition-colors',
              dragging ? 'border-electric/60 bg-electric/10' : 'border-line bg-white/[0.02]',
            )}
          >
            <FileUp className="mx-auto h-6 w-6 text-electric-400" />
            <div className="mt-2 text-sm font-semibold text-strong">Send a file</div>
            <p className="mx-auto mt-1 max-w-sm text-[0.68rem] leading-relaxed text-muted">
              Images, video, PDFs and documents. Transfers go directly peer-to-peer over the encrypted data channel — the
              receiving device must accept each file.
            </p>
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={status !== 'connected'}
              className="btn btn-primary mt-3 px-4 py-2 text-xs"
            >
              <Paperclip className="h-3.5 w-3.5" /> Choose files
            </button>
            <input ref={inputRef} type="file" multiple hidden onChange={(event) => pick(event.target.files)} />
            {status !== 'connected' && <p className="mt-2 text-[0.62rem] text-amber">Waiting for the data channel to open.</p>}
          </div>

          {pendingIncoming.length > 0 && (
            <div className="mt-4 space-y-2">
              <div className="text-[0.62rem] font-semibold uppercase tracking-[0.14em] text-amber">Awaiting your approval</div>
              {pendingIncoming.map((item) => (
                <div key={item.id} className="rounded-xl border border-amber/30 bg-amber/[0.07] p-3">
                  <div className="flex items-center gap-2">
                    <span className="grid h-8 w-8 place-items-center rounded-lg bg-amber/15 text-amber">{iconFor(item.mime)}</span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-strong">{item.name}</div>
                      <div className="text-[0.62rem] text-muted">{formatBytes(item.size)} · incoming</div>
                    </div>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => rejectTransfer(item.id)} className="btn btn-ghost py-1.5 text-[0.68rem]">
                      <X className="h-3.5 w-3.5" /> Reject
                    </button>
                    <button type="button" onClick={() => acceptTransfer(item.id)} className="btn btn-primary py-1.5 text-[0.68rem]">
                      <Check className="h-3.5 w-3.5" /> Accept
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="mt-4 space-y-2">
            {active.length === 0 && pendingIncoming.length === 0 ? (
              <p className="rounded-xl border border-line bg-white/[0.02] px-3 py-4 text-center text-[0.68rem] text-muted">
                No transfers in this session yet.
              </p>
            ) : (
              active.map((item) => (
                <div key={item.id} className="rounded-xl border border-line bg-white/[0.03] p-3">
                  <div className="flex items-center gap-2">
                    <span
                      className={cx(
                        'grid h-8 w-8 place-items-center rounded-lg',
                        item.direction === 'out' ? 'bg-electric/15 text-electric-400' : 'bg-violet/15 text-violet-400',
                      )}
                    >
                      {item.direction === 'out' ? <ArrowUpFromLine className="h-4 w-4" /> : <ArrowDownToLine className="h-4 w-4" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold text-strong">{item.name}</div>
                      <div className="text-[0.62rem] text-muted">
                        {formatBytes(item.size)} · {formatSpeed(item.speedBps)}
                        {item.error ? ` · ${item.error}` : ''}
                      </div>
                    </div>
                    <Badge tone={statusTone(item)}>{item.status}</Badge>
                  </div>

                  {item.status === 'sending' || item.status === 'receiving' ? (
                    <div className="mt-2">
                      <Progress value={item.progress} />
                      <div className="mt-1 flex items-center justify-between text-[0.6rem] text-muted">
                        <span>{Math.round(item.progress * 100)}%</span>
                        <button type="button" onClick={() => cancelTransfer(item.id)} className="text-rose hover:underline">
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : null}

                  {item.status === 'complete' && item.direction === 'in' && item.url && (
                    <a
                      href={item.url}
                      download={item.name}
                      className="mt-2 inline-flex items-center gap-1.5 text-[0.66rem] font-semibold text-electric-400 hover:underline"
                    >
                      <ArrowDownToLine className="h-3 w-3" /> Save to this device
                    </a>
                  )}
                </div>
              ))
            )}
          </div>

          <p className="mt-3 text-[0.6rem] leading-relaxed text-muted">
            Received files live in browser memory only until you save them, and disappear when the session ends.
          </p>
        </>
      )}
    </GlassCard>
  );
}
