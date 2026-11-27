import { Link, Navigate, useParams } from 'react-router-dom';
import { Hourglass } from 'lucide-react';
import { MODULES, STATUS } from '../config/modules.js';

export default function ModuleStatus() {
  const m = MODULES.find((x) => x.key === useParams().key);
  if (!m) return <Navigate to="/" replace />;
  if (m.status === 'available') return <Navigate to={m.path ?? '/'} replace />;
  return (
    <div className="mx-auto mt-12 max-w-md text-center">
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600"><m.icon size={26} /></span>
      <h1 className="page-title">{m.name}</h1>
      <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600"><Hourglass size={12} /> {STATUS[m.status]}</p>
      <p className="mt-4 text-sm text-slate-500">This module is on the roadmap and is not available yet. It will appear in the menu as soon as it is ready.</p>
      <Link to="/" className="btn btn-secondary mt-6">Back to Home</Link>
    </div>
  );
}
