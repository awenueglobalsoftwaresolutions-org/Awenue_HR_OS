import { useCallback, useEffect, useMemo, useState } from 'react';
import { CalendarClock, CheckCircle2, Download, FileText, IndianRupee, Mail, MapPin, Phone, Star, Trash2, Upload, Briefcase, XCircle } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal, ConfirmDialog } from '../../components/ui/Modal.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import { CATEGORIES, categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';

export const STAGE = { APPLIED: 'Applied', SCREENING: 'Screening', INTERVIEW: 'Interview', OFFER: 'Offer', HIRED: 'Hired', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn' };
export const STAGE_STYLE = { APPLIED: 'bg-slate-100 text-slate-700', SCREENING: 'bg-sky-50 text-sky-700', INTERVIEW: 'bg-violet-50 text-violet-700', OFFER: 'bg-amber-50 text-amber-800', HIRED: 'bg-emerald-50 text-emerald-700', REJECTED: 'bg-rose-50 text-rose-700', WITHDRAWN: 'bg-slate-100 text-slate-500' };
export const NEXT = { APPLIED: ['SCREENING', 'REJECTED', 'WITHDRAWN'], SCREENING: ['INTERVIEW', 'REJECTED', 'WITHDRAWN'], INTERVIEW: ['OFFER', 'REJECTED', 'WITHDRAWN'], OFFER: ['HIRED', 'REJECTED'], HIRED: [], REJECTED: [], WITHDRAWN: [] };
export const CRITERIA = [['technical', 'Technical depth'], ['communication', 'Communication'], ['problem', 'Problem solving'], ['ownership', 'Ownership & culture']];
export const OFFER_STYLE = { DRAFT: 'bg-slate-100 text-slate-600', SENT: 'bg-sky-50 text-sky-700', ACCEPTED: 'bg-emerald-50 text-emerald-700', DECLINED: 'bg-rose-50 text-rose-700', WITHDRAWN: 'bg-slate-100 text-slate-500' };
const rupees = (n) => `₹${Number(n).toLocaleString('en-IN')}`;
const stars = (n) => [1, 2, 3, 4, 5].map((i) => <Star key={i} size={13} className={i <= (n ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-200'} />);
const Chip = ({ children, className = '' }) => <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${className}`}>{children}</span>;

export async function downloadFile(id, fileName, toast) {
  try {
    const res = await fetch(`/api/documents/${id}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: fileName }).click();
    URL.revokeObjectURL(url);
  } catch (e) { toast.error(e.message); }
}

// ---------- overview: contact, stage moves, rating, history
function Overview({ c, app, can, reload }) {
  const toast = useToast();
  const [reason, setReason] = useState(null);
  const [busy, setBusy] = useState(false);
  const act = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) toast.success(msg); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const move = (to, note) => act(() => api(`/recruitment/applications/${app.id}/stage`, { method: 'POST', body: { to, ...(note && { note }) } }), `Moved to ${STAGE[to].toLowerCase()}`).then(() => setReason(null));
  const rate = (r) => act(() => api(`/recruitment/applications/${app.id}/rating`, { method: 'PATCH', body: { rating: r } }));
  return (
    <div className="grid gap-6 md:grid-cols-[1fr_1fr]">
      <div className="space-y-5">
        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Stage</h3>
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={STAGE_STYLE[app.stage]}>{STAGE[app.stage]}</Chip>
            <span className="text-xs text-slate-400">since {fmtDate(app.updatedAt)}</span>
          </div>
          {can && NEXT[app.stage].length > 0 && (
            <div className="flex flex-wrap gap-2">
              {NEXT[app.stage].map((s) => (
                <button key={s} disabled={busy} onClick={() => (s === 'REJECTED' || s === 'WITHDRAWN' ? setReason({ to: s, note: '' }) : move(s))}
                  className={`btn btn-sm ${s === 'REJECTED' ? 'btn-outline-danger' : 'btn-secondary'}`}>{s === 'HIRED' ? 'Hire…' : `Move to ${STAGE[s].toLowerCase()}`}</button>
              ))}
            </div>
          )}
          {reason && (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <p className="text-xs text-slate-600">Why {reason.to === 'REJECTED' ? 'reject' : 'withdraw'}? The reason is kept in the history.</p>
              <textarea rows={2} maxLength={500} value={reason.note} onChange={(e) => setReason({ ...reason, note: e.target.value })} className={inputCls} data-autofocus />
              <div className="flex justify-end gap-2"><button onClick={() => setReason(null)} className="btn btn-secondary btn-sm">Back</button>
                <button disabled={busy || (reason.to === 'REJECTED' && !reason.note.trim())} onClick={() => move(reason.to, reason.note.trim())} className="btn btn-danger btn-sm">{reason.to === 'REJECTED' ? 'Reject' : 'Withdraw'}</button></div>
            </div>
          )}
        </section>
        <section className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Rating</h3>
          <div className="flex items-center gap-1">
            {[1, 2, 3, 4, 5].map((i) => (
              <button key={i} disabled={!can || busy} onClick={() => rate(app.rating === i ? null : i)} aria-label={`Rate ${i} of 5`} className="rounded p-0.5 hover:scale-110 disabled:hover:scale-100">
                <Star size={20} className={i <= (app.rating ?? 0) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'} />
              </button>
            ))}
            <span className="ml-2 text-xs text-slate-500">{app.rating ? `${app.rating} / 5` : 'Not rated'}</span>
          </div>
        </section>
      </div>
      <section className="space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">History</h3>
        <ol className="relative space-y-3 border-l border-slate-200 pl-5">
          {[...app.events].reverse().map((e) => (
            <li key={e.id} className="text-sm">
              <span className="absolute -left-[5px] mt-1.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-4 ring-white" aria-hidden="true" />
              <p className="text-slate-800">{e.fromStage && e.fromStage !== e.toStage ? `${STAGE[e.fromStage]} → ` : ''}<span className="font-medium">{STAGE[e.toStage]}</span></p>
              <p className="text-xs text-slate-400">{fmtDate(e.createdAt)}</p>
              {e.note && <p className="mt-0.5 text-xs italic text-slate-500">“{e.note}”</p>}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}

// ---------- resume
function Resume({ c, can, reload }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [toRemove, setToRemove] = useState(null);
  const upload = async (file) => {
    if (!file) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/recruitment/candidates/${c.id}/resume?fileName=${encodeURIComponent(file.name)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${tokenStore.get()}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      toast.success('Resume attached'); reload();
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/recruitment/candidates/${c.id}/resume/${toRemove.id}`, { method: 'DELETE' }); toast.success('Resume removed'); setToRemove(null); reload(); }
    catch (e) { toast.error(e.message); setToRemove(null); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      {can && (
        <label className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed border-slate-200 p-6 text-center transition-colors hover:border-brand-300 hover:bg-brand-50/30 ${busy ? 'pointer-events-none opacity-60' : ''}`}>
          <Upload size={22} className="text-brand-600" />
          <span className="text-sm font-medium text-slate-700">{busy ? 'Uploading…' : 'Attach resume or portfolio'}</span>
          <span className="text-xs text-slate-400">PDF, Word, PNG or JPEG · up to 10 MB</span>
          <input type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" className="sr-only" onChange={(e) => upload(e.target.files?.[0])} />
        </label>
      )}
      {c.resumes.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No files attached yet.</p> : (
        <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
          {c.resumes.map((r) => (
            <li key={r.id} className="flex items-center gap-3 px-4 py-3">
              <FileText size={18} className="shrink-0 text-slate-400" />
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-medium text-slate-800">{r.fileName}</p><p className="text-xs text-slate-400">Added {fmtDate(r.createdAt)}</p></div>
              <button onClick={() => downloadFile(r.id, r.fileName, toast)} className="btn btn-secondary btn-sm"><Download size={13} /> Open</button>
              {can && <button onClick={() => setToRemove(r)} className="icon-btn h-8 w-8 hover:text-red-600" aria-label={`Remove ${r.fileName}`}><Trash2 size={14} /></button>}
            </li>
          ))}
        </ul>
      )}
      {toRemove && <ConfirmDialog title="Remove file" busy={busy} message={`Remove ${toRemove.fileName}? It is kept for the record but hidden.`} onConfirm={remove} onCancel={() => setToRemove(null)} />}
    </div>
  );
}

// ---------- interviews and scorecards
function Interviews({ app, c, can, reload }) {
  const toast = useToast();
  const [form, setForm] = useState({ round: 1, scheduledAt: '', mode: 'ONSITE', interviewer: null });
  const [busy, setBusy] = useState(false);
  const schedule = async (e) => {
    e.preventDefault();
    if (!form.interviewer?.user) { toast.error('Choose an interviewer who has a login'); return; }
    setBusy(true);
    try {
      await api(`/recruitment/applications/${app.id}/interviews`, { method: 'POST', body: { round: Number(form.round), scheduledAt: new Date(form.scheduledAt).toISOString(), mode: form.mode, interviewerId: form.interviewer.user.id } });
      toast.success('Interview scheduled'); setForm({ round: 1, scheduledAt: '', mode: 'ONSITE', interviewer: null }); reload();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  const sc = app.scorecards ?? [];
  const panelAvg = useMemo(() => { const v = sc.map((s) => s.average).filter((x) => x != null); return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null; }, [sc]);
  return (
    <div className="space-y-5">
      {sc.length > 0 && (
        <section className="card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-semibold text-slate-800">Panel summary</p>
            <Chip className="bg-slate-100 text-slate-700">{panelAvg ?? '—'} / 4 · {sc.length} scorecard{sc.length === 1 ? '' : 's'}</Chip>
          </div>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {CRITERIA.map(([k, l]) => {
              const vals = sc.map((s) => s.scores?.[k]).filter((x) => x != null);
              const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
              return (
                <div key={k} className="flex items-center justify-between text-sm"><span className="text-slate-600">{l}</span>
                  <span className="flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100"><span className="block h-1.5 rounded-full bg-brand-500" style={{ width: `${avg ? (avg / 4) * 100 : 0}%` }} /></span><span className="w-8 text-right tabular-nums text-slate-700">{avg ? avg.toFixed(1) : '—'}</span></span></div>
              );
            })}
          </div>
        </section>
      )}
      {app.interviews.length === 0 && <p className="text-sm text-slate-400">No interviews yet.</p>}
      <ul className="space-y-2">
        {app.interviews.map((iv) => {
          const card = sc.find((s) => s.id === iv.id);
          return (
            <li key={iv.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3 text-sm">
              <div>
                <p className="font-medium text-slate-800">Round {iv.round} · {iv.mode.toLowerCase()}</p>
                <p className="text-xs text-slate-500"><CalendarClock size={12} className="mr-1 inline" />{new Date(iv.scheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p>
              </div>
              <div className="flex items-center gap-2">
                {card?.average != null && <Chip className="bg-slate-100 text-slate-700">{card.average} · {card.recommendation}</Chip>}
                <Chip className={iv.result === 'PASS' ? 'bg-emerald-50 text-emerald-700' : iv.result === 'FAIL' ? 'bg-rose-50 text-rose-700' : 'bg-slate-100 text-slate-500'}>{iv.result === 'PENDING' ? 'Awaiting feedback' : iv.result === 'PASS' ? 'Passed' : 'Not passed'}</Chip>
              </div>
            </li>
          );
        })}
      </ul>
      {can && app.stage === 'INTERVIEW' && (
        <form onSubmit={schedule} className="grid gap-3 rounded-xl border border-dashed border-slate-300 p-4 sm:grid-cols-2">
          <p className="text-sm font-medium text-slate-800 sm:col-span-2">Schedule an interview</p>
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Round</span><input type="number" min="1" max="10" value={form.round} onChange={(e) => setForm({ ...form, round: e.target.value })} className={inputCls} /></label>
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Format</span>
            <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })} className={inputCls}><option value="ONSITE">In person</option><option value="VIDEO">Video</option><option value="PHONE">Phone</option></select></label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block font-medium text-slate-600">Date and time</span><input required type="datetime-local" value={form.scheduledAt} onChange={(e) => setForm({ ...form, scheduledAt: e.target.value })} className={inputCls} /></label>
          <div className="text-xs sm:col-span-2"><span className="mb-1 block font-medium text-slate-600">Interviewer</span><ManagerPicker value={form.interviewer} onChange={(v) => setForm({ ...form, interviewer: v })} />
            {form.interviewer && !form.interviewer.user && <p className="mt-1 text-red-600">This person has no login, so they cannot submit a scorecard.</p>}</div>
          <button disabled={busy || !form.scheduledAt || !form.interviewer?.user} className="btn btn-primary sm:col-span-2">Send invite</button>
        </form>
      )}
      {app.stage !== 'INTERVIEW' && app.interviews.length === 0 && <p className="text-xs text-slate-400">Move the candidate to Interview to schedule rounds.</p>}
    </div>
  );
}

// ---------- offer and hiring
function Offer({ app, can, reload, opening }) {
  const toast = useToast();
  const [form, setForm] = useState({ offeredCtc: '', joiningDate: '', notes: '' });
  const [hire, setHire] = useState(null);
  const [busy, setBusy] = useState(false);
  const [checklists, setChecklists] = useState(null); // null = not allowed to see checklists
  useEffect(() => { api('/onboarding/templates').then((t) => setChecklists(t.filter((x) => x.isActive))).catch(() => setChecklists(null)); }, []);
  const current = app.offers?.[0];
  const hasAccepted = app.offers?.some((o) => o.status === 'ACCEPTED');
  const act = async (fn, msg) => { setBusy(true); try { await fn(); if (msg) toast.success(msg); reload(); } catch (e) { toast.error(e.message); } finally { setBusy(false); } };
  const offerAction = (id, action) => act(() => api(`/recruitment/offers/${id}`, { method: 'POST', body: { action } }), { send: 'Offer sent', accept: 'Offer accepted', decline: 'Offer declined', withdraw: 'Offer withdrawn' }[action]);
  const create = (e) => { e.preventDefault(); act(() => api(`/recruitment/applications/${app.id}/offers`, { method: 'POST', body: { offeredCtc: Number(form.offeredCtc), joiningDate: form.joiningDate || null, notes: form.notes.trim() || null } }).then(() => setForm({ offeredCtc: '', joiningDate: '', notes: '' })), 'Offer drafted'); };
  const doHire = async (e) => {
    e.preventDefault(); setBusy(true);
    try {
      const body = { joiningDate: hire.joiningDate || undefined, category: hire.category, workEmail: hire.workEmail || undefined, onboardingTemplateId: hire.checklistId || undefined };
      const r = await api(`/recruitment/applications/${app.id}/hire`, { method: 'POST', body });
      toast.success(`Hired. Employee record ${r.employeeCode} created.`);
      if (r.onboarding.started) toast.success('Onboarding checklist started for the new joiner.');
      else toast.error(r.onboarding.reason);
      setHire(null); reload();
    } catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };

  if (app.stage !== 'OFFER' && !current) return <p className="text-sm text-slate-400">Offers are made once a candidate reaches the Offer stage.</p>;
  return (
    <div className="space-y-5">
      {current && (
        <section className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div>
            <p className="flex items-center gap-2 text-sm font-semibold text-slate-800"><IndianRupee size={15} /> {rupees(current.offeredCtc)} a year</p>
            <p className="text-xs text-slate-500">{current.joiningDate ? `Joining ${fmtDate(current.joiningDate)}` : 'No joining date set'}{current.sentAt && ` · sent ${fmtDate(current.sentAt)}`}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Chip className={OFFER_STYLE[current.status]}>{current.status.charAt(0) + current.status.slice(1).toLowerCase()}</Chip>
            {can && current.status === 'DRAFT' && <><button disabled={busy} onClick={() => offerAction(current.id, 'send')} className="btn btn-primary btn-sm">Send offer</button><button disabled={busy} onClick={() => offerAction(current.id, 'withdraw')} className="btn btn-secondary btn-sm">Discard</button></>}
            {can && current.status === 'SENT' && <><button disabled={busy} onClick={() => offerAction(current.id, 'accept')} className="btn btn-success btn-sm"><CheckCircle2 size={13} /> Accepted</button><button disabled={busy} onClick={() => offerAction(current.id, 'decline')} className="btn btn-outline-danger btn-sm">Declined</button><button disabled={busy} onClick={() => offerAction(current.id, 'withdraw')} className="btn btn-secondary btn-sm">Withdraw</button></>}
          </div>
        </section>
      )}
      {can && app.stage === 'OFFER' && (!current || ['DECLINED', 'WITHDRAWN'].includes(current.status)) && (
        <form onSubmit={create} className="grid gap-3 rounded-xl border border-dashed border-slate-300 p-4 sm:grid-cols-2">
          <p className="text-sm font-medium text-slate-800 sm:col-span-2">Make an offer</p>
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Annual CTC (₹)</span><input required type="number" min="1" value={form.offeredCtc} onChange={(e) => setForm({ ...form, offeredCtc: e.target.value })} className={inputCls} /></label>
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Joining date</span><input type="date" value={form.joiningDate} onChange={(e) => setForm({ ...form, joiningDate: e.target.value })} className={inputCls} /></label>
          <label className="text-xs sm:col-span-2"><span className="mb-1 block font-medium text-slate-600">Notes for the file</span><input maxLength={500} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className={inputCls} /></label>
          <button disabled={busy || !form.offeredCtc} className="btn btn-primary sm:col-span-2">Save draft offer</button>
        </form>
      )}
      {can && hasAccepted && app.stage === 'OFFER' && !hire && (
        <button onClick={() => setHire({ joiningDate: current?.joiningDate?.slice(0, 10) ?? '', category: opening?.employmentType ?? 'FULL_TIME', workEmail: '', checklistId: checklists?.length === 1 ? checklists[0].id : '' })} className="btn btn-success w-full"><Briefcase size={15} /> Hire and start onboarding</button>
      )}
      {hire && (
        <form onSubmit={doHire} className="grid gap-3 rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 sm:grid-cols-2">
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Joining date</span><input required type="date" value={hire.joiningDate} onChange={(e) => setHire({ ...hire, joiningDate: e.target.value })} className={inputCls} /></label>
          <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">Employment type</span>
            <select value={hire.category} onChange={(e) => setHire({ ...hire, category: e.target.value })} className={inputCls}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          {checklists && (
            <label className="text-xs sm:col-span-2"><span className="mb-1 block font-medium text-slate-600">Onboarding checklist</span>
              <select value={hire.checklistId} onChange={(e) => setHire({ ...hire, checklistId: e.target.value })} className={inputCls}>
                <option value="">{checklists.length ? 'Choose a checklist…' : 'No active checklists'}</option>
                {checklists.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.tasks.length} tasks</option>)}
              </select>
              <span className="mt-1 block text-slate-400">Tasks are scheduled from the joining date. Leave empty to start one later.</span>
            </label>
          )}
          <label className="text-xs sm:col-span-2"><span className="mb-1 block font-medium text-slate-600">Work email (blank uses {app.candidate?.email ?? 'their email'})</span><input type="email" value={hire.workEmail} onChange={(e) => setHire({ ...hire, workEmail: e.target.value })} className={inputCls} /></label>
          <div className="flex justify-end gap-2 sm:col-span-2"><button type="button" onClick={() => setHire(null)} className="btn btn-secondary btn-sm">Cancel</button><button disabled={busy} className="btn btn-success btn-sm">Confirm hire</button></div>
        </form>
      )}
      {app.stage === 'HIRED' && (
        <div className="space-y-2 rounded-lg bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <p className="flex items-center gap-2"><CheckCircle2 size={16} /> Hired. Their employee record is in People.</p>
          {app.onboarding ? (
            <p className="flex flex-wrap items-center gap-2 text-emerald-900">Onboarding {app.onboarding.status === 'COMPLETED' ? 'complete' : 'in progress'} · <b className="tabular-nums">{app.onboarding.done} of {app.onboarding.total}</b> tasks done
              <a href="/onboarding" className="font-medium underline underline-offset-2">Open checklist</a></p>
          ) : <p className="text-emerald-900">No checklist was started for this hire.</p>}
        </div>
      )}
      {(app.stage === 'REJECTED' || app.stage === 'WITHDRAWN') && <p className="flex items-center gap-2 text-sm text-slate-500"><XCircle size={15} /> This application is closed.</p>}
    </div>
  );
}

// ---------- profile modal
export default function CandidatePanel({ candidateId, appId: initialApp, onClose, onChanged, openingsById = {} }) {
  const toast = useToast();
  const { can } = useAuth();
  const manage = can('recruitment.manage');
  const [c, setC] = useState(null);
  const [tab, setTab] = useState('overview');
  const [appId, setAppId] = useState(initialApp);

  const load = useCallback(() => api(`/recruitment/candidates/${candidateId}`).then((d) => { setC(d); setAppId((cur) => (d.applications.some((a) => a.id === cur) ? cur : d.applications[0]?.id)); onChanged?.(); }).catch((e) => toast.error(e.message)), [candidateId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const app = c?.applications.find((a) => a.id === appId) ?? c?.applications[0];
  const opening = app ? openingsById[app.opening.id] ?? app.opening : null;
  const tabs = [['overview', 'Overview'], ['resume', `Resume${c?.resumes.length ? ` · ${c.resumes.length}` : ''}`], ['interviews', `Interviews${app?.interviews.length ? ` · ${app.interviews.length}` : ''}`], ['offer', 'Offer & hire']];

  return (
    <Modal title={c ? fullName(c) : 'Candidate'} onClose={onClose} size="xl">
      {!c ? <p className="loading">Loading…</p> : (
        <div className="space-y-6">
          <header className="flex flex-wrap items-center gap-4">
            <Avatar name={fullName(c)} seed={c.id} size="lg" />
            <div className="min-w-0 flex-1">
              <p className="text-lg font-semibold text-slate-900">{fullName(c)}</p>
              <p className="text-sm text-slate-600">{c.currentTitle ?? 'Title not recorded'}{c.experienceYears != null && <span className="text-slate-400"> · {c.experienceYears} yrs</span>}</p>
              <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                <span className="flex items-center gap-1"><Mail size={12} /> {c.email}</span>
                {c.phone && <span className="flex items-center gap-1"><Phone size={12} /> {c.phone}</span>}
                {c.location && <span className="flex items-center gap-1"><MapPin size={12} /> {c.location}</span>}
                {c.source && <span>via {c.source}</span>}
              </div>
            </div>
            {c.applications.length > 1 && (
              <select value={app?.id} onChange={(e) => setAppId(e.target.value)} className={`${inputCls} w-auto`} aria-label="Application">
                {c.applications.map((a) => <option key={a.id} value={a.id}>{a.opening.title} · {STAGE[a.stage]}</option>)}
              </select>
            )}
          </header>

          {!app ? <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">This candidate has no applications yet.</p> : (
            <>
              <div className="flex items-center justify-between gap-3 rounded-lg bg-slate-50 px-4 py-2.5 text-sm">
                <span className="font-medium text-slate-800">{app.opening.title}</span>
                <Chip className={STAGE_STYLE[app.stage]}>{STAGE[app.stage]}</Chip>
              </div>
              <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Candidate sections">
                {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={`tab ${tab === k ? 'tab-active' : ''}`}>{l}</button>)}
              </nav>
              {tab === 'overview' && <Overview c={c} app={app} can={manage} reload={load} />}
              {tab === 'resume' && <Resume c={c} can={manage} reload={load} />}
              {tab === 'interviews' && <Interviews app={app} c={c} can={manage} reload={load} />}
              {tab === 'offer' && <Offer app={app} can={manage} reload={load} opening={opening} />}
            </>
          )}
        </div>
      )}
    </Modal>
  );
}
