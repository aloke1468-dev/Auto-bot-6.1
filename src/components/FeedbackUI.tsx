import {AlertTriangle, CheckCircle2, Info, X} from 'lucide-react';
import {useEffect} from 'react';
import type {ConfirmState, ToastItem} from '../types';

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({toasts, onDismiss}: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-[calc(100vw-2rem)] max-w-sm pointer-events-none"
      role="status"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const icon =
          toast.kind === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-[#20c997] shrink-0 mt-0.5" />
          ) : toast.kind === 'error' ? (
            <AlertTriangle className="h-4 w-4 text-[#ff5968] shrink-0 mt-0.5" />
          ) : toast.kind === 'warning' ? (
            <AlertTriangle className="h-4 w-4 text-[#f5c451] shrink-0 mt-0.5" />
          ) : (
            <Info className="h-4 w-4 text-[#5ea8ff] shrink-0 mt-0.5" />
          );

        const borderClass =
          toast.kind === 'success'
            ? 'border-[#20c997]/40'
            : toast.kind === 'error'
              ? 'border-[#ff5968]/45'
              : toast.kind === 'warning'
                ? 'border-[#f5c451]/45'
                : 'border-[#2e455f]';

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl bg-[#101e2e] border ${borderClass} px-3.5 py-3 shadow-lg shadow-black/40`}
          >
            {icon}
            <div className="min-w-0 flex-1">
              <p className="text-xs font-semibold text-[#edf4fc]">{toast.title}</p>
              {toast.message && (
                <p className="mt-0.5 text-[11px] leading-relaxed text-[#8ea3b9]">{toast.message}</p>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="p-1 -m-1 text-[#8ea3b9] hover:text-[#edf4fc] transition-colors"
              aria-label="Dismiss notification"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface ConfirmModalProps {
  state: ConfirmState | null;
  onCancel: () => void;
}

export function ConfirmModal({state, onCancel}: ConfirmModalProps) {
  useEffect(() => {
    if (!state) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [state, onCancel]);

  if (!state) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl bg-[#101e2e] border border-[#2e455f] p-5 shadow-2xl shadow-black/60"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="confirm-modal-title" className="text-base font-bold text-[#edf4fc]">
          {state.title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#8ea3b9]">{state.message}</p>
        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg bg-[#152538] text-[#edf4fc] border border-[#223449] hover:bg-[#1c3048] transition-colors whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              state.onConfirm();
              onCancel();
            }}
            className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
              state.tone === 'danger'
                ? 'bg-[#ff5968] text-[#07111e] hover:bg-[#ff7280]'
                : 'bg-[#20c997] text-[#061b15] hover:bg-[#3ad7a8]'
            }`}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
