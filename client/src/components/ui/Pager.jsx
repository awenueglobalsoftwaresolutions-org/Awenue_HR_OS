import { ChevronLeft, ChevronRight } from 'lucide-react';

// Previous / next controls shared by every paged list.
export default function Pager({ page, pages, onChange }) {
  return (
    <div className="flex items-center gap-2">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className="btn btn-secondary btn-sm" aria-label="Previous page"><ChevronLeft size={14} /> Prev</button>
      <span className="tabular-nums text-xs text-slate-500">Page {page} of {pages}</span>
      <button type="button" disabled={page >= pages} onClick={() => onChange(page + 1)} className="btn btn-secondary btn-sm" aria-label="Next page">Next <ChevronRight size={14} /></button>
    </div>
  );
}
