import { ToastMessage } from '../types';

interface ToastContainerProps {
  toasts: ToastMessage[];
  onDismiss: (id: string) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed top-4 right-4 z-50 flex flex-col gap-2 w-full max-w-sm pointer-events-none px-4 sm:px-0"
    >
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        const containerStyle = isSuccess
          ? 'bg-white dark:bg-slate-900 border-emerald-500/40 text-slate-900 dark:text-slate-100'
          : isError
            ? 'bg-white dark:bg-slate-900 border-red-500/40 text-slate-900 dark:text-slate-100'
            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-900 dark:text-slate-100';

        const iconClass = isSuccess
          ? 'fa-solid fa-circle-check text-[#10B981]'
          : isError
            ? 'fa-solid fa-circle-exclamation text-[#EF4444]'
            : 'fa-solid fa-circle-info text-slate-500 dark:text-slate-400';

        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-3 rounded-lg border p-3.5 shadow-lg transition-all duration-150 ${containerStyle}`}
          >
            <i className={`${iconClass} mt-0.5 text-base shrink-0`} aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium leading-snug">{toast.message}</p>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-semibold text-[#10B981] hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <i className="fa-solid fa-print" aria-hidden="true" />
                  <span>{toast.actionLabel}</span>
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="Fechar notificação"
              className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors p-1 -m-1 cursor-pointer shrink-0"
            >
              <i className="fa-solid fa-xmark text-sm" aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
