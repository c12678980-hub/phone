import { motion, AnimatePresence } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useConnect } from '../state/ConnectContext';
import { cx } from './ui';

export function NoticeToast() {
  const { notice, dismissNotice } = useConnect();

  return (
    <div className="pointer-events-none fixed inset-x-0 top-3 z-50 flex justify-center px-3">
      <AnimatePresence>
        {notice && (
          <motion.div
            key={notice.at}
            initial={{ opacity: 0, y: -14, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.22 }}
            className={cx(
              'pointer-events-auto flex w-full max-w-md items-start gap-2 rounded-xl border px-3.5 py-2.5 backdrop-blur-xl',
              notice.level === 'error'
                ? 'border-rose/40 bg-rose/15 text-rose'
                : notice.level === 'warn'
                  ? 'border-amber/40 bg-amber/15 text-amber'
                  : notice.level === 'success'
                    ? 'border-mint/40 bg-mint/15 text-mint'
                    : 'border-electric/40 bg-electric/15 text-electric-400',
            )}
            role="status"
          >
            {notice.level === 'error' ? (
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : notice.level === 'warn' ? (
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            ) : notice.level === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            ) : (
              <Info className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="flex-1 text-[0.72rem] leading-relaxed text-strong">{notice.message}</span>
            <button type="button" onClick={dismissNotice} aria-label="Dismiss notification" className="shrink-0 opacity-70 hover:opacity-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
