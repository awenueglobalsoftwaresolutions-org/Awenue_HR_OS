import { useAuth } from '../lib/auth.jsx';
import { MODULES } from '../config/modules.js';

export default function Home() {
  const { user } = useAuth();
  const count = (s) => MODULES.filter((m) => m.status === s).length;
  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="page-title">Welcome</h1>
      <p className="text-slate-600">Signed in as <b>{user.email}</b> ({user.role}, {user.permissions.length} permissions).</p>
      <div className="grid grid-cols-3 gap-4">
        {[['available', 'Available'], ['development', 'In Development'], ['soon', 'Coming Soon']].map(([k, label]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-2xl font-semibold">{count(k)}</p>
            <p className="text-sm text-slate-500">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
