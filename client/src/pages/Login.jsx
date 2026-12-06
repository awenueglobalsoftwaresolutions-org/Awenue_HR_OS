import { useState } from 'react';
import { CalendarDays, Eye, EyeOff, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../lib/auth.jsx';
import { inputCls } from '../lib/constants.js';

const POINTS = [
  [Users, 'One record for every employee', 'People, teams and reporting lines in one place.'],
  [CalendarDays, 'Leave, attendance and schedules', 'Requests, approvals and rosters without spreadsheets.'],
  [ShieldCheck, 'Access that follows the role', 'Everyone sees only what they should.'],
];

export default function Login() {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setError(''); setBusy(true);
    try { await login(email, password); } catch (err) { setError(err.message); } finally { setBusy(false); }
  };

  return (
    <div className="grid min-h-dvh bg-ink-50 lg:grid-cols-[1.05fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden border-r border-ink-100 bg-white p-12 lg:flex">
        <div className="flex items-center gap-3">
          <span className="logo-mark h-10 w-10 text-lg">A</span>
          <span className="font-display text-lg font-bold tracking-tight text-ink-900">Awenue HR OS</span>
        </div>
        <div className="max-w-md space-y-8">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">People Operations</p>
            <h2 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-ink-900">The people operations hub for your whole company.</h2>
          </div>
          <ul className="space-y-5">
            {POINTS.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600 ring-1 ring-brand-100"><Icon className="h-5 w-5" /></span>
                <div>
                  <span className="block text-sm font-semibold text-ink-900">{title}</span>
                  <span className="block text-sm text-ink-500">{text}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-ink-400">© {new Date().getFullYear()} Awenue</p>
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5 rounded-2xl border border-ink-100 bg-white p-7 shadow-card animate-fade-up">
          <div className="flex items-center gap-2.5 lg:hidden">
            <span className="logo-mark h-9 w-9 text-base">A</span>
            <span className="font-display font-bold text-ink-900">Awenue HR OS</span>
          </div>
          <div>
            <h1 className="page-title">Welcome back</h1>
            <p className="page-subtitle">Sign in to your Awenue HR OS account.</p>
          </div>
          {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
          <label className="block">
            <span className="label">Email</span>
            <input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="you@company.com" />
          </label>
          <label className="block">
            <span className="label">Password</span>
            <span className="relative block">
              <input type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} pr-10`} />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1.5 top-1.5 rounded-lg p-1.5 text-ink-400 hover:text-ink-700" aria-label={show ? 'Hide password' : 'Show password'}>
                {show ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </span>
          </label>
          <button disabled={busy} className="btn btn-primary w-full py-2.5">{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="text-center text-xs text-ink-400">Forgot your password? Ask your HR administrator to reset it.</p>
        </form>
      </main>
    </div>
  );
}
