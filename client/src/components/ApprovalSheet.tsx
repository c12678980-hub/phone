import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, MonitorSmartphone, ShieldCheck, Smartphone, UserCheck, X } from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { PERMISSION_LIST, type PermissionKey } from '../lib/types';
import { Badge, Modal, Toggle, cx } from './ui';

export function ApprovalSheet() {
  const { request, approve, reject } = useConnect();
  const [granted, setGranted] = useState<PermissionKey[]>([]);
  const [remember, setRemember] = useState(true);
  const [remaining, setRemaining] = useState(0);

  useEffect(() => {
    if (!request) return;
    setGranted(request.requestedPermissions);
    setRemember(true);
  }, [request]);

  useEffect(() => {
    if (!request) return;
    const tick = () => setRemaining(Math.max(0, Math.round((request.expiresAt - Date.now()) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [request]);

  const riskCount = useMemo(
    () => PERMISSION_LIST.filter((permission) => granted.includes(permission.key) && permission.risk === 'high').length,
    [granted],
  );

  if (!request) return null;

  const info = request.guest.info;

  return (
    <Modal
      open
      title="Connection request"
      subtitle="Review the device and every requested permission before anything starts."
      maxWidth="max-w-xl"
    >
      <div className="flex items-center gap-3 rounded-2xl border border-electric/25 bg-gradient-to-r from-electric/10 via-violet/10 to-transparent p-3.5">
        <div className="grid h-11 w-11 place-items-center rounded-xl border border-electric/40 bg-electric/15 text-electric-400">
          <Smartphone className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-strong">{request.guest.name}</div>
          <div className="truncate text-[0.68rem] text-muted">
            {String(info.browser ?? 'Unknown browser')} · {String(info.os ?? 'Unknown OS')} · {String(info.type ?? 'device')}
          </div>
        </div>
        <Badge tone={remaining > 30 ? 'info' : 'warn'} dot>
          {remaining}s
        </Badge>
      </div>

      <div className="mt-4">
        <div className="flex items-center justify-between">
          <div className="text-[0.66rem] font-semibold uppercase tracking-[0.14em] text-muted">Requested access</div>
          <Badge tone="violet">
            <UserCheck className="h-3 w-3" /> {granted.length} of {request.requestedPermissions.length} granted
          </Badge>
        </div>

        <div className="mt-2 space-y-2">
          {PERMISSION_LIST.filter((permission) => request.requestedPermissions.includes(permission.key)).map((permission) => {
            const active = granted.includes(permission.key);
            return (
              <div
                key={permission.key}
                className={cx(
                  'flex items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors',
                  active ? 'border-electric/30 bg-electric/[0.07]' : 'border-line bg-white/[0.02] opacity-70',
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs font-semibold text-strong">
                    {permission.label}
                    <span
                      className={cx(
                        'rounded-full px-1.5 py-0.5 text-[0.55rem] uppercase tracking-wider',
                        permission.risk === 'high' ? 'bg-rose/15 text-rose' : permission.risk === 'medium' ? 'bg-amber/15 text-amber' : 'bg-mint/15 text-mint',
                      )}
                    >
                      {permission.risk}
                    </span>
                  </div>
                  <p className="mt-0.5 text-[0.66rem] leading-relaxed text-muted">{permission.description}</p>
                </div>
                <Toggle
                  checked={active}
                  label={`Grant ${permission.label}`}
                  onChange={(next) => setGranted((prev) => (next ? [...prev, permission.key] : prev.filter((key) => key !== permission.key)))}
                />
              </div>
            );
          })}
        </div>
      </div>

      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-white/[0.03] px-3 py-2.5">
          <div>
            <div className="text-xs font-semibold text-strong">Remember this device</div>
            <div className="text-[0.64rem] text-muted">Saves a local profile only. Approval is still required every session.</div>
          </div>
          <Toggle checked={remember} onChange={setRemember} label="Remember this device" />
        </div>

        {riskCount > 0 && (
          <div className="flex items-start gap-2 rounded-xl border border-amber/30 bg-amber/10 px-3 py-2 text-[0.68rem] text-amber">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>
              {riskCount} sensitive permission{riskCount > 1 ? 's' : ''} selected. Screen and camera capture are visible in
              your system status bar for the whole session.
            </span>
          </div>
        )}

        <div className="flex items-start gap-2 rounded-xl border border-line bg-white/[0.02] px-3 py-2 text-[0.66rem] text-muted">
          <ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0 text-mint" />
          <span>You can revoke any permission from the dashboard at any time, and disconnecting ends the session for both devices.</span>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-2 gap-2">
        <button type="button" onClick={() => reject(request.requestId)} className="btn btn-ghost py-2.5 text-sm">
          <X className="h-4 w-4" /> Reject
        </button>
        <button
          type="button"
          onClick={() => approve(request.requestId, granted, remember)}
          disabled={granted.length === 0}
          className="btn btn-primary py-2.5 text-sm"
        >
          <Check className="h-4 w-4" /> Approve connection
        </button>
      </div>

      {granted.length === 0 && (
        <p className="mt-2 text-center text-[0.65rem] text-muted">
          <MonitorSmartphone className="mr-1 inline h-3 w-3" />
          Grant at least one permission, or reject the request.
        </p>
      )}
    </Modal>
  );
}
