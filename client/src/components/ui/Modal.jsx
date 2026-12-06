import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

const SIZES = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl', xl: 'max-w-4xl' };

// Open dialogs are tracked so only the top-most one reacts to Escape and the page scroll stays locked until the last one closes.
const stack = [];
let scrollLocks = 0;

export function Modal({ title, onClose, children, size = 'md' }) {
  const id = useId();
  const panel = useRef(null);

  useEffect(() => {
    const previous = document.activeElement;
    stack.push(id);
    if (scrollLocks++ === 0) document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape' && stack[stack.length - 1] === id) { e.stopPropagation(); onClose(); } };
    document.addEventListener('keydown', onKey);
    const first = panel.current?.querySelector('[data-autofocus], input:not([type=hidden]):not([type=file]), select, textarea');
    (first ?? panel.current)?.focus({ preventScroll: true });
    return () => {
      document.removeEventListener('keydown', onKey);
      stack.splice(stack.indexOf(id), 1);
      if (--scrollLocks === 0) document.body.style.overflow = '';
      previous?.focus?.({ preventScroll: true });
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center overflow-y-auto bg-ink-900/40 p-0 backdrop-blur-[1px] animate-fade-in sm:items-center sm:p-4"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div ref={panel} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby={id}
        className={`flex max-h-[92dvh] w-full ${SIZES[size] ?? SIZES.md} flex-col rounded-t-2xl border border-ink-100 bg-white shadow-pop outline-none animate-pop-in sm:max-h-[90dvh] sm:rounded-2xl`}>
        <div className="flex shrink-0 items-center justify-between gap-4 border-b border-ink-100 px-5 py-4">
          <h2 id={id} className="truncate text-base font-semibold text-ink-900">{title}</h2>
          <button type="button" onClick={onClose} className="icon-btn -mr-1.5 h-8 w-8" aria-label="Close"><X size={18} /></button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

export function ConfirmDialog({ title, message, confirmLabel = 'Delete', busy, onConfirm, onCancel }) {
  return (
    <Modal title={title} onClose={onCancel} size="sm">
      <p className="mb-6 text-sm leading-relaxed text-ink-600">{message}</p>
      <div className="flex justify-end gap-2">
        <button onClick={onCancel} className="btn btn-ghost">Cancel</button>
        <button onClick={onConfirm} disabled={busy} className="btn btn-outline !border-red-300 !text-red-600 hover:!bg-red-50" data-autofocus>{busy ? 'Working…' : confirmLabel}</button>
      </div>
    </Modal>
  );
}
