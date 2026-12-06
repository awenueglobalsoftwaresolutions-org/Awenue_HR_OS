import { useCallback, useEffect, useState } from 'react';
import { Plus, Search, UserPlus } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { CATEGORIES, categoryLabel, fmtDate, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

const OPEN_STATUS = { DRAFT: ['Draft', 'bg-slate-100 text-slate-600'], OPEN: ['Open', 'bg-green-50 text-green-700'], ON_HOLD: ['On hold', 'bg-amber-50 text-amber-700'], CLOSED: ['Closed', 'bg-slate-100 text-slate-500'] };
const STAGE = { APPLIED: 'Applied', SCREENING: 'Screening', INTERVIEW: 'Interview', OFFER: 'Offer', HIRED: 'Hired', REJECTED: 'Rejected', WITHDRAWN: 'Withdrawn' };
const COLUMNS = ['APPLIED', 'SCREENING', 'INTERVIEW', 'OFFER', 'HIRED'];
// Mirrors the server's stage rules for showing buttons. The server remains the authority.
const NEXT = { APPLIED: ['SCREENING', 'REJECTED', 'WITHDRAWN'], SCREENING: ['INTERVIEW', 'REJECTED', 'WITHDRAWN'], INTERVIEW: ['OFFER', 'REJECTED', 'WITHDRAWN'], OFFER: ['HIRED', 'REJECTED'], HIRED: [], REJECTED: [], WITHDRAWN: [] };
const LIMIT = 15;

function OpeningModal({ item, departments, designations, locations, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ title: item?.title ?? '', departmentId: item?.departmentId ?? '', designationId: item?.designationId ?? '', locationId: item?.locationId ?? '', employmentType: item?.employmentType ?? 'FULL_TIME', openings: item?.openings ?? 1, status: item?.status ?? 'DRAFT', description: item?.description ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = { ...v, title: v.title.trim(), openings: Number(v.openings), departmentId: v.departmentId || null, designationId: v.designationId || null, locationId: v.locationId || null, description: v.description.trim() || null };
    try { await api(item ? `/recruitment/openings/${item.id}` : '/recruitment/openings', { method: item ? 'PATCH' : 'POST', body }); toast.success('Opening saved'); onDone(); }
    catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  const sel = (k, list, labelKey, empty) => (
    <select value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={inputCls}>
      <option value="">{empty}</option>{list.map((x) => <option key={x.id} value={x.id}>{x[labelKey]}</option>)}
    </select>
  );
  return (
    <Modal title={item ? 'Edit opening' : 'New job opening'} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Job title *</span><input required maxLength={120} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Department</span>{sel('departmentId', departments, 'name', 'None')}</label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Designation</span>{sel('designationId', designations, 'title', 'None')}</label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Location</span>{sel('locationId', locations, 'name', 'None')}</label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Employment type</span>
            <select value={v.employmentType} onChange={(e) => setV({ ...v, employmentType: e.target.value })} className={inputCls}>{CATEGORIES.map((c) => <option key={c} value={c}>{categoryLabel(c)}</option>)}</select></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Openings</span><input type="number" min="1" max="100" value={v.openings} onChange={(e) => setV({ ...v, openings: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Status</span>
            <select value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })} className={inputCls}>{Object.entries(OPEN_STATUS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></label>
        </div>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Description</span><textarea rows={4} maxLength={5000} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={inputCls} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  );
}

function OpeningsPanel() {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState(null);
  const [refs, setRefs] = useState({ departments: [], designations: [], locations: [] });
  useEffect(() => {
    Promise.all([api('/org/departments?limit=200'), api('/org/designations?limit=200'), api('/org/locations?limit=200')])
      .then(([d, g, l]) => setRefs({ departments: d.items, designations: g.items, locations: l.items })).catch(() => {});
  }, []);
  useEffect(() => { setPage(1); }, [q]);
  const load = useCallback(() => {
    const p = new URLSearchParams({ page, limit: LIMIT });
    if (q) p.set('q', q);
    api(`/recruitment/openings?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [page, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search openings…" className={`${inputCls} w-64 pl-9`} /></div>
        <button onClick={() => setEditing({})} className="btn btn-primary"><Plus size={16} /> New opening</button>
      </div>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Position', 'Department', 'Location', 'Filled', 'Pipeline', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No openings yet.</td></tr>}
            {data.items.map((o) => {
              const active = Object.entries(o.pipeline).filter(([k]) => !['REJECTED', 'WITHDRAWN', 'HIRED'].includes(k)).reduce((s, [, n]) => s + n, 0);
              return (
                <tr key={o.id} className="border-b border-slate-100 last:border-0">
                  <td className="px-4 py-3"><p className="font-medium">{o.title}</p><p className="text-xs text-slate-400">{categoryLabel(o.employmentType)}{o.designationTitle && ` · ${o.designationTitle}`}</p></td>
                  <td className="px-4 py-3 text-slate-600">{o.departmentName ?? '—'}</td>
                  <td className="px-4 py-3 text-slate-600">{o.locationName ?? '—'}</td>
                  <td className="px-4 py-3 tabular-nums">{o.filledCount} / {o.openings}</td>
                  <td className="px-4 py-3 text-slate-600">{active} active</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${OPEN_STATUS[o.status][1]}`}>{OPEN_STATUS[o.status][0]}</span></td>
                  <td className="px-4 py-3 text-right"><button onClick={() => setEditing(o)} className="btn btn-secondary btn-sm">Edit</button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} openings</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
      {editing && <OpeningModal item={editing.id ? editing : null} {...refs} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function AddCandidate({ openingId, onClose, onDone }) {
  const toast = useToast();
  const [v, setV] = useState({ firstName: '', lastName: '', email: '', phone: '', source: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const candidate = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, x.trim() || undefined]));
    try { await api(`/recruitment/openings/${openingId}/applications`, { method: 'POST', body: { candidate } }); toast.success('Candidate added to the pipeline'); onDone(); }
    catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Add candidate" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">First name *</span><input required value={v.firstName} onChange={(e) => setV({ ...v, firstName: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Last name *</span><input required value={v.lastName} onChange={(e) => setV({ ...v, lastName: e.target.value })} className={inputCls} /></label>
          <label className="col-span-2 block text-sm"><span className="mb-1 block text-slate-600">Email *</span><input required type="email" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Phone</span><input value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Source</span><input placeholder="Referral, job board…" value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} className={inputCls} /></label>
        </div>
        <p className="text-xs text-slate-400">If this email already exists, the existing candidate is reused.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Adding…' : 'Add'}</button>
        </div>
      </form>
    </Modal>
  );
}

function ApplicationModal({ appId, onClose, onChanged }) {
  const toast = useToast();
  const [app, setApp] = useState(null);
  const [rejectNote, setRejectNote] = useState(null);
  const [iv, setIv] = useState({ round: 1, scheduledAt: '', mode: 'ONSITE', interviewer: null });
  const [hire, setHire] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/recruitment/applications/${appId}`).then(setApp).catch((e) => toast.error(e.message)), [appId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  if (!app) return <Modal title="Candidate" onClose={onClose} size="lg"><p className="loading">Loading…</p></Modal>;

  const run = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast.success(msg); await load(); onChanged?.(); }
    catch (e) { toast.error(e.details?.map((d) => d.message).join('; ') || e.message); } finally { setBusy(false); }
  };
  const move = (to, note) => run(() => api(`/recruitment/applications/${appId}/stage`, { method: 'POST', body: { to, note } }), `Moved to ${STAGE[to].toLowerCase()}`).then(() => setRejectNote(null));
  const schedule = (e) => {
    e.preventDefault();
    run(() => api(`/recruitment/applications/${appId}/interviews`, { method: 'POST', body: { round: Number(iv.round), scheduledAt: new Date(iv.scheduledAt).toISOString(), mode: iv.mode, interviewerId: iv.interviewer.user.id } })
      .then(() => setIv({ round: 1, scheduledAt: '', mode: 'ONSITE', interviewer: null })), 'Interview scheduled');
  };
  const doHire = (e) => {
    e.preventDefault();
    run(() => api(`/recruitment/applications/${appId}/hire`, { method: 'POST', body: { ...hire, workEmail: hire.workEmail || undefined } })
      .then((r) => toast.success(`Employee record created: ${r.employeeCode}`)), 'Hired').then(() => setHire(null));
  };

  const c = app.candidate;
  return (
    <Modal title={`${c.firstName} ${c.lastName}`} onClose={onClose} size="lg">
      <div className="space-y-5 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-slate-600">{app.opening.title}</p>
            <p className="text-xs text-slate-400">{c.email}{c.phone && ` · ${c.phone}`}{c.source && ` · via ${c.source}`}</p>
          </div>
          <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">{STAGE[app.stage]}</span>
        </div>

        <label className="flex items-center gap-2"><span className="text-slate-600">Rating</span>
          <select value={app.rating ?? ''} onChange={(e) => run(() => api(`/recruitment/applications/${appId}/rating`, { method: 'PATCH', body: { rating: e.target.value ? Number(e.target.value) : null } }), 'Rating saved')} className={`${inputCls} w-32`}>
            <option value="">Not rated</option>{[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} / 5</option>)}
          </select></label>

        {NEXT[app.stage].length > 0 && (
          <div className="space-y-2">
            <p className="text-slate-600">Move to</p>
            <div className="flex flex-wrap gap-2">
              {NEXT[app.stage].map((s) => (
                <button key={s} disabled={busy} onClick={() => (s === 'REJECTED' ? setRejectNote('') : move(s))}
                  className={`rounded-lg border px-3 py-1.5 text-xs ${s === 'REJECTED' ? 'border-red-200 text-red-600 hover:bg-red-50' : 'border-slate-200 hover:bg-slate-50'}`}>{STAGE[s]}</button>
              ))}
            </div>
            {rejectNote !== null && (
              <div className="space-y-2 rounded-lg border border-red-200 p-3">
                <textarea rows={2} maxLength={500} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} placeholder="Reason (shared in the candidate's history)" className={inputCls} />
                <div className="flex justify-end gap-2">
                  <button onClick={() => setRejectNote(null)} className="btn btn-secondary btn-sm">Back</button>
                  <button disabled={busy || !rejectNote.trim()} onClick={() => move('REJECTED', rejectNote.trim())} className="btn btn-danger">Reject candidate</button>
                </div>
              </div>
            )}
          </div>
        )}

        {app.stage === 'INTERVIEW' && (
          <div className="space-y-3">
            <p className="font-medium text-slate-700">Interviews</p>
            {app.interviews.length === 0 && <p className="text-xs text-slate-400">None scheduled.</p>}
            <ul className="space-y-1">
              {app.interviews.map((x) => (
                <li key={x.id} className="flex justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2 text-xs">
                  <span>Round {x.round} · {x.mode.toLowerCase()} · {new Date(x.scheduledAt).toLocaleString()}</span>
                  <span className="font-medium">{x.result === 'PENDING' ? 'Awaiting feedback' : x.result}</span>
                </li>
              ))}
            </ul>
            <form onSubmit={schedule} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-3">
              <input type="number" min="1" max="10" value={iv.round} onChange={(e) => setIv({ ...iv, round: e.target.value })} className={inputCls} title="Round" />
              <select value={iv.mode} onChange={(e) => setIv({ ...iv, mode: e.target.value })} className={inputCls}>
                <option value="ONSITE">On site</option><option value="VIDEO">Video</option><option value="PHONE">Phone</option>
              </select>
              <input required type="datetime-local" value={iv.scheduledAt} onChange={(e) => setIv({ ...iv, scheduledAt: e.target.value })} className={`${inputCls} col-span-2`} />
              <div className="col-span-2"><ManagerPicker value={iv.interviewer} onChange={(e) => setIv({ ...iv, interviewer: e })} />
                {iv.interviewer && !iv.interviewer.user && <p className="mt-1 text-xs text-red-600">This person has no login, so they cannot give feedback. Pick someone else.</p>}</div>
              <button disabled={busy || !iv.interviewer?.user || !iv.scheduledAt} className="btn btn-primary col-span-2">Schedule interview</button>
            </form>
          </div>
        )}

        {app.stage === 'OFFER' && !hire && (
          <button onClick={() => setHire({ joiningDate: '', category: 'FULL_TIME', workEmail: '' })} className="btn btn-success w-full">Hire and create employee record</button>
        )}
        {hire && (
          <form onSubmit={doHire} className="grid grid-cols-2 gap-2 rounded-lg border border-green-200 p-3">
            <label className="text-xs"><span className="mb-1 block text-slate-600">Joining date *</span><input required type="date" value={hire.joiningDate} onChange={(e) => setHire({ ...hire, joiningDate: e.target.value })} className={inputCls} /></label>
            <label className="text-xs"><span className="mb-1 block text-slate-600">Category</span>
              <select value={hire.category} onChange={(e) => setHire({ ...hire, category: e.target.value })} className={inputCls}>{CATEGORIES.map((x) => <option key={x} value={x}>{categoryLabel(x)}</option>)}</select></label>
            <label className="col-span-2 text-xs"><span className="mb-1 block text-slate-600">Work email (blank = {c.email})</span><input type="email" value={hire.workEmail} onChange={(e) => setHire({ ...hire, workEmail: e.target.value })} className={inputCls} /></label>
            <div className="col-span-2 flex justify-end gap-2">
              <button type="button" onClick={() => setHire(null)} className="btn btn-secondary btn-sm">Cancel</button>
              <button disabled={busy} className="btn btn-success">Confirm hire</button>
            </div>
          </form>
        )}

        <div>
          <p className="mb-2 font-medium text-slate-700">History</p>
          <ol className="space-y-1 border-l border-slate-200 pl-4 text-xs text-slate-600">
            {app.events.map((e) => <li key={e.id}>{e.fromStage ? `${STAGE[e.fromStage]} → ` : ''}{STAGE[e.toStage]} · {new Date(e.createdAt).toLocaleDateString()}{e.note && <span className="italic"> — {e.note}</span>}</li>)}
          </ol>
        </div>
      </div>
    </Modal>
  );
}

function PipelinePanel() {
  const toast = useToast();
  const [openings, setOpenings] = useState([]);
  const [openingId, setOpeningId] = useState('');
  const [items, setItems] = useState(null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(null);
  const [adding, setAdding] = useState(false);
  useEffect(() => {
    api('/recruitment/openings?limit=100').then((d) => { setOpenings(d.items); if (d.items[0]) setOpeningId(d.items[0].id); }).catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    if (!openingId) return;
    const p = new URLSearchParams({ openingId, limit: 200 });
    if (q) p.set('q', q);
    api(`/recruitment/applications?${p}`).then((d) => setItems(d.items)).catch((e) => toast.error(e.message));
  }, [openingId, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setItems(null); const t = setTimeout(load, 200); return () => clearTimeout(t); }, [load]);
  const current = openings.find((o) => o.id === openingId);
  const grouped = Object.fromEntries(STAGE_KEYS().map((s) => [s, []]));
  for (const a of items ?? []) (grouped[a.stage] ??= []).push(a);
  const offRamp = items ? items.filter((a) => ['REJECTED', 'WITHDRAWN'].includes(a.stage)) : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={openingId} onChange={(e) => setOpeningId(e.target.value)} className={`${inputCls} w-72`}>
          {openings.length === 0 && <option value="">No openings yet</option>}
          {openings.map((o) => <option key={o.id} value={o.id}>{o.title} ({OPEN_STATUS[o.status][0]})</option>)}
        </select>
        <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search candidates…" className={`${inputCls} w-56 pl-9`} /></div>
        {current?.status === 'OPEN' && <button onClick={() => setAdding(true)} className="btn btn-primary ml-auto"><Plus size={16} /> Add candidate</button>}
      </div>
      {!openingId && <p className="text-sm text-slate-500">Create a job opening first.</p>}
      {openingId && (
        <div className="grid gap-3 overflow-x-auto pb-2" style={{ gridTemplateColumns: `repeat(${COLUMNS.length}, minmax(180px, 1fr))` }}>
          {COLUMNS.map((s) => (
            <div key={s} className="min-h-40 rounded-xl bg-slate-100/70 p-2">
              <p className="mb-2 flex justify-between px-1 text-xs font-medium uppercase text-slate-500"><span>{STAGE[s]}</span><span>{grouped[s]?.length ?? 0}</span></p>
              <ul className="space-y-2">
                {grouped[s]?.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => setOpen(a.id)} className="w-full rounded-lg border border-slate-200 bg-white p-3 text-left text-sm hover:border-brand-500">
                      <p className="font-medium">{fullName(a.candidate)}</p>
                      <p className="truncate text-xs text-slate-400">{a.candidate.email}</p>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
      {offRamp.length > 0 && (
        <div className="text-sm text-slate-500">
          Closed: {offRamp.map((a) => `${fullName(a.candidate)} (${STAGE[a.stage].toLowerCase()})`).join(' · ')}
        </div>
      )}
      {open && <ApplicationModal appId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {adding && <AddCandidate openingId={openingId} onClose={() => setAdding(false)} onDone={() => { setAdding(false); load(); }} />}
    </div>
  );
}

const STAGE_KEYS = () => COLUMNS;

function MyInterviews() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [draft, setDraft] = useState({});
  const load = useCallback(() => api('/recruitment/interviews/mine').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const save = async (x) => {
    const d = draft[x.id] ?? { feedback: x.feedback ?? '', result: x.result };
    try { await api(`/recruitment/interviews/${x.id}`, { method: 'PATCH', body: { feedback: d.feedback.trim(), result: d.result } }); toast.success('Feedback saved'); load(); }
    catch (e) { toast.error(e.message); }
  };
  if (!items) return <p className="loading">Loading…</p>;
  if (!items.length) return <p className="text-sm text-slate-500">No interviews assigned to you.</p>;
  return (
    <ul className="space-y-3">
      {items.map((x) => {
        const d = draft[x.id] ?? { feedback: x.feedback ?? '', result: x.result };
        return (
          <li key={x.id} className="rounded-xl border border-slate-200 bg-white p-4">
            <div className="flex flex-wrap justify-between gap-2">
              <p className="font-medium">{x.candidate} <span className="text-sm font-normal text-slate-500">· {x.position}</span></p>
              <p className="text-xs text-slate-500">Round {x.round} · {x.mode.toLowerCase()} · {new Date(x.scheduledAt).toLocaleString()}</p>
            </div>
            <div className="mt-3 grid gap-2 sm:grid-cols-[1fr_160px]">
              <textarea rows={2} maxLength={2000} placeholder="Feedback" value={d.feedback} onChange={(e) => setDraft({ ...draft, [x.id]: { ...d, feedback: e.target.value } })} className={inputCls} />
              <div className="flex flex-col gap-2">
                <select value={d.result} onChange={(e) => setDraft({ ...draft, [x.id]: { ...d, result: e.target.value } })} className={inputCls}>
                  <option value="PENDING">Pending</option><option value="PASS">Pass</option><option value="FAIL">Fail</option>
                </select>
                <button onClick={() => save(x)} className="btn btn-primary">Save feedback</button>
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
  const tabs = [
    can('recruitment.manage') && 'Openings',
    can('recruitment.read') && 'Pipeline',
    can('recruitment.read') && 'My interviews',
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader icon={UserPlus} title="Recruitment" subtitle="Job openings, candidate pipeline, interviews, and hiring into employee records." />
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-ink-200">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'Openings' && <OpeningsPanel />}
      {tab === 'Pipeline' && <PipelinePanel />}
      {tab === 'My interviews' && <MyInterviews />}
    </div>
  );
}
