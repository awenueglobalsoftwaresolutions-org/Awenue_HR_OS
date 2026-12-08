import { useCallback, useEffect, useMemo, useState } from 'react';
import { BarChart3, Briefcase, Plus, Search, Star, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import { inputCls, fmtDate, fullName, categoryLabel, CATEGORIES } from '../../lib/constants.js';
import { todayISO } from '../../lib/dates.js';
import CandidatePanel, { CRITERIA, STAGE, STAGE_STYLE } from './CandidatePanel.jsx';

const OPEN_STATUS = { DRAFT: ['Draft', 'bg-slate-100 text-slate-600'], OPEN: ['Open', 'bg-emerald-50 text-emerald-700'], ON_HOLD: ['On hold', 'bg-amber-50 text-amber-800'], CLOSED: ['Closed', 'bg-slate-100 text-slate-500'] };
const COLUMNS = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
const CLOSED = ['REJECTED', 'WITHDRAWN'];
const daysIn = (d) => Math.max(0, Math.floor((Date.now() - new Date(d).getTime()) / 864e5));
const monthsAgo = (n) => new Date(Date.now() - n * 30 * 864e5).toISOString().slice(0, 10);

// ---------- candidate card on the board
function Card({ a, onOpen }) {
  return (
    <button onClick={() => onOpen(a)} className="group w-full rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-md">
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{a.candidate.firstName[0]}{a.candidate.lastName[0]}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 group-hover:text-brand-700">{fullName(a.candidate)}</p>
          <p className="truncate text-xs text-slate-500">{a.candidate.currentTitle ?? a.candidate.email}</p>
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-400">
        <span className="flex items-center gap-0.5">{a.rating ? [1, 2, 3, 4, 5].slice(0, a.rating).map((i) => <Star key={i} size={10} className="fill-amber-400 text-amber-400" />) : <span>Not rated</span>}</span>
        <span className="tabular-nums">{daysIn(a.updatedAt)}d in stage</span>
      </div>
      {a.offerStatus && <span className="mt-2 inline-block rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">Offer {a.offerStatus.toLowerCase()}</span>}
    </button>
  );
}

// ---------- pipeline board
function PipelinePanel({ openings, canManage }) {
  const toast = useToast();
  const [openingId, setOpeningId] = useState(openings[0]?.id ?? '');
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => { if (!openingId && openings[0]) setOpeningId(openings[0].id); }, [openings]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    if (!openingId) return;
    const p = new URLSearchParams({ openingId, limit: 200 });
    if (q) p.set('q', q);
    api(`/recruitment/applications?${p}`).then((d) => setItems(d.items)).catch((e) => toast.error(e.message));
  }, [openingId, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems(null); const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);

  const current = openings.find((o) => o.id === openingId);
  const byStage = useMemo(() => { const m = Object.fromEntries([...COLUMNS, ...CLOSED].map((s) => [s, []])); for (const a of items ?? []) m[a.stage]?.push(a); return m; }, [items]);
  const total = items?.length ?? 0;
  const hired = byStage.HIRED.length;
  const openingsLeft = current ? Math.max(0, current.openings - current.filledCount) : 0;

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center gap-3 p-3">
        <select value={openingId} onChange={(e) => setOpeningId(e.target.value)} className={`${inputCls} w-auto min-w-[16rem] flex-1`} aria-label="Job opening">
          {openings.length === 0 && <option value="">No openings yet</option>}
          {openings.map((o) => <option key={o.id} value={o.id}>{o.title} · {OPEN_STATUS[o.status][0]}</option>)}
        </select>
        <div className="relative min-w-[12rem]"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a candidate" className={`${inputCls} pl-9`} aria-label="Find candidate" /></div>
        <div className="flex items-center gap-4 text-xs text-slate-500 tabular-nums"><span><b className="text-slate-800">{total}</b> in pipeline</span><span><b className="text-slate-800">{openingsLeft}</b> position{openingsLeft === 1 ? '' : 's'} open</span></div>
        {canManage && current?.status === 'OPEN' && <button onClick={() => setAdding(true)} className="btn btn-primary ml-auto"><Plus size={16} /> Add candidate</button>}
      </div>

      {!openingId ? (
        <div className="card px-6 py-14 text-center"><Briefcase size={26} className="mx-auto mb-3 text-slate-300" /><p className="font-medium text-slate-800">Create a job opening first</p><p className="mt-1 text-sm text-slate-500">Candidates are tracked against an opening.</p></div>
      ) : items === null ? (
        <div className="grid gap-3 lg:grid-cols-5" aria-busy="true">{COLUMNS.map((c) => <div key={c} className="h-72 animate-pulse rounded-xl bg-slate-200/50" />)}</div>
      ) : (
        <>
          <div className="grid gap-3 overflow-x-auto pb-2 lg:grid-cols-5">
            {COLUMNS.map((s) => (
              <section key={s} className="flex min-w-[15rem] flex-col rounded-xl bg-slate-100/70 p-2">
                <header className="mb-2 flex items-center justify-between px-1.5 pt-1">
                  <span className="flex items-center gap-2"><span className={`h-2 w-2 rounded-full ${STAGE_STYLE[s].split(' ')[0].replace('bg-', 'bg-')}`} /><span className="text-xs font-semibold uppercase tracking-wide text-slate-600">{STAGE[s]}</span></span>
                  <span className="rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold tabular-nums text-slate-600">{byStage[s].length}</span>
                </header>
                <ul className="flex flex-1 flex-col gap-2">
                  {byStage[s].length === 0 && <li className="rounded-lg border border-dashed border-slate-300 px-3 py-6 text-center text-xs text-slate-400">No one here</li>}
                  {byStage[s].map((a) => <li key={a.id}><Card a={a} onOpen={(x) => setOpen(x)} /></li>)}
                </ul>
              </section>
            ))}
          </div>
          {CLOSED.some((s) => byStage[s].length) && (
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Closed · {CLOSED.reduce((n, s) => n + byStage[s].length, 0)}</p>
              <div className="flex flex-wrap gap-2">
                {CLOSED.flatMap((s) => byStage[s]).map((a) => (
                  <button key={a.id} onClick={() => setOpen(a)} className="rounded-full border border-slate-200 px-3 py-1 text-xs text-slate-600 hover:border-brand-200 hover:text-brand-700">{fullName(a.candidate)} <span className="text-slate-400">· {STAGE[a.stage].toLowerCase()}</span></button>
                ))}
              </div>
            </div>
          )}
          {hired > 0 && <p className="text-xs text-slate-500">{hired} hired from this opening so far.</p>}
        </>
      )}

      {open && <CandidatePanel candidateId={open.candidate.id} appId={open.id} openingsById={Object.fromEntries(openings.map((o) => [o.id, o]))} onClose={() => setOpen(null)} onChanged={load} />}
      {adding && <AddCandidate openingId={openingId} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </div>
  );
}

function AddCandidate({ openingId, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ firstName: '', lastName: '', email: '', phone: '', currentTitle: '', experienceYears: '', location: '', source: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const candidate = { firstName: v.firstName.trim(), lastName: v.lastName.trim(), email: v.email.trim(), phone: v.phone.trim() || undefined, source: v.source.trim() || undefined, currentTitle: v.currentTitle.trim() || undefined, location: v.location.trim() || undefined, experienceYears: v.experienceYears === '' ? undefined : Number(v.experienceYears) };
    try { await api(`/recruitment/openings/${openingId}/applications`, { method: 'POST', body: { candidate } }); toast.success('Candidate added to the pipeline'); onDone(); }
    catch (err) { setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message); } finally { setBusy(false); }
  };
  const f = (k, label, props = {}) => (
    <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">{label}</span><input value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls} {...props} /></label>
  );
  return (
    <Modal title="Add candidate" onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-2">
          {f('firstName', 'First name *', { required: true, maxLength: 60, 'data-autofocus': true })}
          {f('lastName', 'Last name *', { required: true, maxLength: 60 })}
          <div className="sm:col-span-2">{f('email', 'Email *', { type: 'email', required: true })}</div>
          {f('phone', 'Phone', { maxLength: 30 })}
          {f('source', 'Where they found us', { placeholder: 'Referral, job board, LinkedIn…', maxLength: 60 })}
          {f('currentTitle', 'Current job title', { maxLength: 120 })}
          {f('experienceYears', 'Years of experience', { type: 'number', min: 0, max: 60 })}
          {f('location', 'Location', { maxLength: 120 })}
        </div>
        <p className="text-xs text-slate-400">An email already on file reuses that candidate, so nobody is entered twice.</p>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Adding…' : 'Add to pipeline'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- openings
function OpeningModal({ item, refs, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ title: item?.title ?? '', departmentId: item?.departmentId ?? '', designationId: item?.designationId ?? '', locationId: item?.locationId ?? '', employmentType: item?.employmentType ?? 'FULL_TIME', openings: item?.openings ?? 1, status: item?.status ?? 'DRAFT', description: item?.description ?? '', closesOn: item?.closesOn?.slice(0, 10) ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = { ...v, title: v.title.trim(), openings: Number(v.openings), departmentId: v.departmentId || null, designationId: v.designationId || null, locationId: v.locationId || null, description: v.description.trim() || null, closesOn: v.closesOn || null };
    try { await api(item ? `/recruitment/openings/${item.id}` : '/recruitment/openings', { method: item ? 'PATCH' : 'POST', body }); toast.success('Opening saved'); onDone(); }
    catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  const sel = (k, list, lk, empty) => (
    <select value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls}><option value="">{empty}</option>{list.map((x) => <option key={x.id} value={x.id}>{x[lk]}</option>)}</select>
  );
  return (
    <Modal title={item ? 'Edit opening' : 'New job opening'} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Job title *</span><input required maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} data-autofocus /></label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Department</span>{sel('departmentId', refs.departments, 'name', 'None')}</label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Job title level</span>{sel('designationId', refs.designations, 'title', 'None')}</label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Location</span>{sel('locationId', refs.locations, 'name', 'None')}</label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Employment type</span><select value={v.employmentType} onChange={(e) => setV({ ...v, employmentType: e.target.value })} className={inputCls}>{CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Positions</span><input type="number" min="1" max="100" value={v.openings} onChange={(e) => setV({ ...v, openings: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Close applications on</span><input type="date" value={v.closesOn} onChange={(e) => setV({ ...v, closesOn: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm sm:col-span-2"><span className="mb-1.5 block font-medium text-slate-700">Status</span>
            <div className="flex flex-wrap gap-2">{Object.entries(OPEN_STATUS).map(([k, [l]]) => <button type="button" key={k} onClick={() => setV({ ...v, status: k })} className={`rounded-full border px-3 py-1 text-xs font-medium ${v.status === k ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-slate-200 text-slate-600'}`}>{l}</button>)}</div>
          </label>
        </div>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Job description</span><textarea rows={5} maxLength={5000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={inputCls} /></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save opening'}</button></div>
      </form>
    </Modal>
  );
}

function OpeningsPanel({ openings, refs, canManage, reload }) {
  const [editing, setEditing] = useState(null);
  return (
    <div className="space-y-4">
      {canManage && <div className="flex justify-end"><button onClick={() => setEditing({})} className="btn btn-primary"><Plus size={16} /> New opening</button></div>}
      {openings.length === 0 ? <p className="card px-6 py-12 text-center text-sm text-slate-500">No openings yet.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {openings.map((o) => {
            const active = Object.entries(o.pipeline).filter(([k]) => !CLOSED.includes(k)).reduce((s, [, n]) => s + n, 0);
            const total = Object.values(o.pipeline).reduce((s, n) => s + n, 0) || 1;
            return (
              <article key={o.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0"><h3 className="truncate font-semibold text-slate-900">{o.title}</h3>
                    <p className="truncate text-xs text-slate-500">{[categoryLabel(o.employmentType), o.departmentName, o.locationName].filter(Boolean).join(' · ')}</p></div>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${OPEN_STATUS[o.status][1]}`}>{OPEN_STATUS[o.status][0]}</span>
                </div>
                <div className="mt-4 flex items-center gap-4 text-sm">
                  <span className="flex items-center gap-1.5 text-slate-600"><Users size={14} /> <b className="tabular-nums text-slate-900">{active}</b> active</span>
                  <span className="text-slate-600"><b className="tabular-nums text-slate-900">{o.filledCount}</b> / {o.openings} filled</span>
                </div>
                <div className="mt-3 flex h-2 overflow-hidden rounded-full bg-slate-100">
                  {COLUMNS.concat(CLOSED).map((s) => o.pipeline[s] ? <span key={s} title={`${STAGE[s]}: ${o.pipeline[s]}`} className={`h-2 ${s === 'HIRED' ? 'bg-emerald-500' : s === 'REJECTED' || s === 'WITHDRAWN' ? 'bg-slate-300' : 'bg-brand-500'}`} style={{ width: `${(o.pipeline[s] / total) * 100}%` }} /> : null)}
                </div>
                <div className="mt-auto flex items-center justify-between pt-4 text-xs text-slate-400">
                  <span>{o.description ? 'Has description' : 'No description'}</span>
                  {canManage && <button onClick={() => setEditing(o)} className="btn btn-secondary btn-sm">Edit</button>}
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editing && <OpeningModal item={editing.id ? editing : null} refs={refs} onClose={() => setEditing(null)} onDone={() => { setEditing(null); reload(); }} />}
    </div>
  );
}

// ---------- hiring report
function Bar({ label, value, max, tone = 'bg-brand-500' }) {
  return (
    <li><div className="mb-1 flex justify-between text-sm"><span className="text-slate-700">{label}</span><span className="tabular-nums text-slate-500">{value}</span></div>
      <div className="h-2 rounded-full bg-slate-100"><div className={`h-2 rounded-full ${tone}`} style={{ width: `${max ? (value / max) * 100 : 0}%` }} /></div></li>
  );
}

function ReportPanel({ openings }) {
  const toast = useToast();
  const [range, setRange] = useState({ from: monthsAgo(3), to: todayISO(), openingId: '' });
  const [data, setData] = useState(null);
  useEffect(() => {
    const p = new URLSearchParams({ from: range.from, to: range.to });
    if (range.openingId) p.set('openingId', range.openingId);
    setData(null);
    api(`/recruitment/reports?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [range]); // eslint-disable-line react-hooks/exhaustive-deps
  const max = Math.max(1, ...(data ? Object.values(data.funnel) : [1]));
  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-end gap-3 p-4">
        <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">From</span><input type="date" value={range.from} onChange={(e) => setRange({ ...range, from: e.target.value })} className={inputCls} /></label>
        <label className="text-xs"><span className="mb-1 block font-medium text-slate-600">To</span><input type="date" value={range.to} onChange={(e) => setRange({ ...range, to: e.target.value })} className={inputCls} /></label>
        <label className="min-w-[14rem] flex-1 text-xs"><span className="mb-1 block font-medium text-slate-600">Opening</span>
          <select value={range.openingId} onChange={(e) => setRange({ ...range, openingId: e.target.value })} className={inputCls}><option value="">All openings</option>{openings.map((o) => <option key={o.id} value={o.id}>{o.title}</option>)}</select></label>
      </div>
      {!data ? <p className="loading">Loading report…</p> : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="card p-4"><p className="text-xs text-slate-500">Applications</p><p className="mt-1 text-2xl font-semibold tabular-nums">{data.total}</p></div>
            <div className="card p-4"><p className="text-xs text-slate-500">Hired</p><p className="mt-1 text-2xl font-semibold tabular-nums text-emerald-700">{data.hired}</p></div>
            <div className="card p-4"><p className="text-xs text-slate-500">Average time to hire</p><p className="mt-1 text-2xl font-semibold tabular-nums">{data.avgTimeToHireDays != null ? `${data.avgTimeToHireDays} days` : '—'}</p></div>
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className="card p-5"><h3 className="mb-4 text-sm font-semibold text-slate-800">Funnel</h3>
              <ul className="space-y-3">{Object.entries(data.funnel).map(([k, v]) => <Bar key={k} label={STAGE[k]} value={v} max={max} tone={k === 'HIRED' ? 'bg-emerald-500' : CLOSED.includes(k) ? 'bg-slate-300' : 'bg-brand-500'} />)}</ul></section>
            <section className="card p-5"><h3 className="mb-4 text-sm font-semibold text-slate-800">Where candidates come from</h3>
              {data.bySource.length === 0 ? <p className="py-6 text-center text-sm text-slate-400">No applications in this period.</p> : (
                <table className="w-full text-sm"><thead className="text-left text-xs uppercase tracking-wide text-slate-500"><tr><th className="py-2 font-medium">Source</th><th className="py-2 text-right font-medium">Applied</th><th className="py-2 text-right font-medium">Hired</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{data.bySource.map((s) => <tr key={s.source}><td className="py-2 text-slate-700">{s.source}</td><td className="py-2 text-right tabular-nums">{s.applied}</td><td className="py-2 text-right tabular-nums text-emerald-700">{s.hired}</td></tr>)}</tbody></table>
              )}</section>
          </div>
        </>
      )}
    </div>
  );
}

// ---------- interviewer's scorecards
function MyInterviews() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState({});
  const load = useCallback(() => api('/recruitment/interviews/mine').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const edit = (x) => draft[x.id] ?? { feedback: x.feedback ?? '', result: x.result, scores: x.scores ?? {} };
  const setD = (x, patch) => setDraft((d) => ({ ...d, [x.id]: { ...edit(x), ...patch } }));
  const save = async (x) => {
    const d = edit(x);
    try { await api(`/recruitment/interviews/${x.id}`, { method: 'PATCH', body: { feedback: d.feedback.trim(), result: d.result, scores: d.scores } }); toast.success('Scorecard saved'); setDraft((s) => { const n = { ...s }; delete n[x.id]; return n; }); load(); }
    catch (e) { toast.error(e.message); }
  };
  if (!items) return <p className="loading">Loading…</p>;
  if (!items.length) return <p className="card px-6 py-12 text-center text-sm text-slate-500">No interviews assigned to you.</p>;
  return (
    <ul className="space-y-4">
      {items.map((x) => {
        const d = edit(x);
        const avg = (() => { const v = Object.values(d.scores).filter(Number.isFinite); return v.length ? (v.reduce((a, b) => a + b, 0) / v.length).toFixed(1) : null; })();
        return (
          <li key={x.id} className="card p-5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div><p className="font-semibold text-slate-900">{x.candidate} <span className="font-normal text-slate-500">· {x.position}</span></p>
                <p className="text-xs text-slate-500">Round {x.round} · {x.mode.toLowerCase()} · {new Date(x.scheduledAt).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</p></div>
              {avg && <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium tabular-nums text-slate-700">Average {avg} / 4</span>}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {CRITERIA.map(([k, l]) => (
                <div key={k}><p className="mb-1.5 text-xs font-medium text-slate-600">{l}</p>
                  <div className="flex gap-1.5" role="radiogroup" aria-label={l}>
                    {[1, 2, 3, 4].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={d.scores[k] === n} onClick={() => setD(x, { scores: { ...d.scores, [k]: n } })}
                        className={`h-8 flex-1 rounded-lg border text-sm font-medium transition-colors ${d.scores[k] === n ? 'border-brand-500 bg-brand-600 text-white' : 'border-slate-200 text-slate-600 hover:border-brand-200'}`}>{n}</button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_180px]">
              <textarea rows={3} maxLength={2000} placeholder="Notes: what went well, what to probe next" value={d.feedback} onChange={(e) => setD(x, { feedback: e.target.value })} className={inputCls} />
              <div className="flex flex-col gap-2">
                <select value={d.result} onChange={(e) => setD(x, { result: e.target.value })} className={inputCls} aria-label="Outcome">
                  <option value="PENDING">Outcome: pending</option><option value="PASS">Pass</option><option value="FAIL">Not passed</option>
                </select>
                <button onClick={() => save(x)} className="btn btn-primary">Save scorecard</button>
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export default function Recruitment() {
  const { can } = useAuth();
  const toast = useToast();
  const canManage = can('recruitment.manage');
  const tabs = [
    can('recruitment.read') && { id: 'pipeline', label: 'Pipeline', icon: Users },
    can('recruitment.read') && { id: 'openings', label: 'Openings', icon: Briefcase },
    can('recruitment.read') && { id: 'reports', label: 'Reports', icon: BarChart3 },
    can('recruitment.read') && { id: 'mine', label: 'My interviews', icon: Star },
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]?.id);
  const [openings, setOpenings] = useState([]);
  const [refs, setRefs] = useState({ departments: [], designations: [], locations: [] });
  const loadOpenings = useCallback(() => api('/recruitment/openings?limit=100').then((d) => setOpenings(d.items)).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    loadOpenings();
    Promise.all([api('/org/departments?limit=200'), api('/org/designations?limit=200'), api('/org/locations?limit=200')])
      .then(([d, g, l]) => setRefs({ departments: d.items, designations: g.items, locations: l.items })).catch(() => {});
  }, [loadOpenings]);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to Recruitment.</p>;
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const open = openings.filter((o) => o.status === 'OPEN').length;
  const pipeline = openings.reduce((s, o) => s + Object.entries(o.pipeline).filter(([k]) => !CLOSED.includes(k) && k !== 'HIRED').reduce((n, [, v]) => n + v, 0), 0);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div><h1 className="page-title">Recruitment</h1><p className="page-subtitle">{open} open position{open === 1 ? '' : 's'} · {pipeline} candidate{pipeline === 1 ? '' : 's'} in progress</p></div>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Recruitment sections">
        {tabs.map((t) => <button key={t.id} role="tab" aria-selected={current.id === t.id} onClick={() => setTab(t.id)} className={`tab flex items-center gap-2 ${current.id === t.id ? 'tab-active' : ''}`}><t.icon size={15} />{t.label}</button>)}
      </nav>
      {current.id === 'pipeline' && <PipelinePanel openings={openings} canManage={canManage} />}
      {current.id === 'openings' && <OpeningsPanel openings={openings} refs={refs} canManage={canManage} reload={loadOpenings} />}
      {current.id === 'reports' && <ReportPanel openings={openings} />}
      {current.id === 'mine' && <MyInterviews />}
    </div>
  );
}
