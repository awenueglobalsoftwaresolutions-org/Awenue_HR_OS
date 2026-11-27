import { useState } from 'react';
import { Eye, EyeOff, Users, ShieldCheck, CalendarDays } from 'lucide-react';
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
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <aside className="relative hidden flex-col justify-between overflow-hidden bg-brand-700 p-12 text-white lg:flex">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 text-lg font-bold">A</span>
          <span className="text-lg font-semibold tracking-tight">Awenue HR OS</span>
        </div>
        <div className="max-w-md">
          <h2 className="text-3xl font-semibold leading-tight tracking-tight">The people operations hub for your whole company.</h2>
          <ul className="mt-10 space-y-6">
            {POINTS.map(([Icon, title, text]) => (
              <li key={title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/10"><Icon size={20} /></span>
                <span><span className="block font-medium">{title}</span><span className="block text-sm text-brand-100">{text}</span></span>
              </li>
            ))}
          </ul>
        </div>
        <p className="text-xs text-brand-200">© {new Date().getFullYear()} Awenue</p>
        <span className="pointer-events-none absolute -bottom-32 -right-32 h-96 w-96 rounded-full bg-white/5" aria-hidden="true" />
      </aside>

      <main className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm space-y-5">
          <div className="lg:hidden">
            <span className="logo-mark mb-4 h-10 w-10 rounded-xl text-lg">A</span>
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
            <p className="mt-1 text-sm text-slate-500">Sign in to your Awenue HR OS account.</p>
          </div>
          {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">{error}</p>}
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-700">Email</span>
            <input type="email" required autoFocus autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} placeholder="you@company.com" />
          </label>
          <label className="block text-sm">
            <span className="mb-1.5 block font-medium text-slate-700">Password</span>
            <span className="relative block">
              <input type={show ? 'text' : 'password'} required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputCls} pr-10`} />
              <button type="button" onClick={() => setShow((s) => !s)} className="absolute right-1.5 top-1.5 rounded p-1.5 text-slate-400 hover:text-slate-600" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff size={16} /> : <Eye size={16} />}</button>
            </span>
          </label>
          <button disabled={busy} className="btn btn-primary w-full py-2.5">{busy ? 'Signing in…' : 'Sign in'}</button>
          <p className="text-center text-xs text-slate-400">Forgot your password? Ask your HR administrator to reset it.</p>
        </form>
      </main>
    </div>
  );
}
