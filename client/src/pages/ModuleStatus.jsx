import { Link, Navigate, useParams } from 'react-router-dom';
import { Hourglass } from 'lucide-react';
import { MODULES, STATUS } from '../config/modules.js';
import Badge from '../components/common/Badge.jsx';

export default function ModuleStatus() {
  const m = MODULES.find((x) => x.key === useParams().key);
  if (!m) return <Navigate to="/" replace />;
  if (m.status === 'available') return <Navigate to={m.path ?? '/'} replace />;
  return (
    <div className="mx-auto mt-12 max-w-md rounded-2xl border border-ink-100 bg-white p-8 text-center shadow-card animate-fade-up">
      <span className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><m.icon size={26} /></span>
      <h1 className="page-title">{m.name}</h1>
      <div className="mt-3 flex justify-center">
        <Badge tone={m.status === 'development' ? 'blue' : 'gray'}><Hourglass size={12} className="mr-1" /> {STATUS[m.status]}</Badge>
      </div>
      <p className="mt-4 text-sm leading-relaxed text-ink-500">This module is on the roadmap and is not available yet. It will appear in the menu as soon as it is ready.</p>
      <Link to="/" className="btn btn-outline mt-6">Back to Home</Link>
    </div>
  );
}
