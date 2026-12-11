import { usePhoto } from '../../lib/photos.js';

const PALETTE = ['bg-brand-200 text-brand-800', 'bg-brand-100 text-brand-700', 'bg-emerald-100 text-emerald-800', 'bg-teal-100 text-teal-800', 'bg-lime-100 text-lime-800', 'bg-stone-200 text-stone-700', 'bg-amber-100 text-amber-800', 'bg-sky-100 text-sky-800'];
const hash = (s = '') => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
export const initialsOf = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join('') || '?';

// Shows the person's photo when they have one (pass employeeId), otherwise initials with a stable colour.
export default function Avatar({ name, seed, employeeId, size = 'md', className = '' }) {
  const photo = usePhoto(employeeId);
  const dims = { sm: 'h-8 w-8 text-xs', md: 'h-10 w-10 text-sm', lg: 'h-16 w-16 text-xl', xl: 'h-20 w-20 text-2xl' }[size];
  if (photo) {
    return <img src={photo} alt="" aria-hidden="true" className={`shrink-0 rounded-full object-cover ${dims} ${className}`} />;
  }
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${dims} ${PALETTE[hash(seed ?? name) % PALETTE.length]} ${className}`} aria-hidden="true">
      {initialsOf(name)}
    </span>
  );
}
