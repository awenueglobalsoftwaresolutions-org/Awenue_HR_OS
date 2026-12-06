const PALETTE = ['bg-rose-100 text-rose-700', 'bg-amber-100 text-amber-700', 'bg-emerald-100 text-emerald-700', 'bg-sky-100 text-sky-700', 'bg-violet-100 text-violet-700', 'bg-fuchsia-100 text-fuchsia-700', 'bg-teal-100 text-teal-700', 'bg-indigo-100 text-indigo-700'];
const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

// Initials avatar with a stable colour per person, so the same employee always looks the same.
export default function Avatar({ name, seed, size = 'md', className = '' }) {
  const dims = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-xl', xl: 'h-20 w-20 text-2xl' }[size];
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${dims} ${PALETTE[hash(seed ?? name) % PALETTE.length]} ${className}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
