interface ConfirmClearModalProps {
  isOpen: boolean;
  itemCount: number;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmClearModal({
  isOpen,
  itemCount,
  onConfirm,
  onCancel,
}: ConfirmClearModalProps) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/50 backdrop-blur-[1px] p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="clear-cart-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 dark:bg-red-950/50 text-[#EF4444]">
            <i className="fa-solid fa-trash-can text-base" aria-hidden="true" />
          </div>
          <div className="flex-1">
            <h2
              id="clear-cart-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              Limpar carrinho?
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Você está prestes a remover{' '}
              <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-200">
                {itemCount} {itemCount === 1 ? 'item' : 'itens'}
              </span>{' '}
              do carrinho atual. Esta ação não pode ser desfeita.
            </p>
          </div>
        </div>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 text-sm font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="px-4 py-2 text-sm font-semibold rounded-lg bg-[#EF4444] hover:bg-red-600 text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 inline-flex items-center gap-2"
          >
            <i className="fa-solid fa-trash-can text-xs" aria-hidden="true" />
            <span>Limpar Carrinho</span>
          </button>
        </div>
      </div>
    </div>
  );
}
