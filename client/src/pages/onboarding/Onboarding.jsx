import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, CheckCircle2, Circle, Copy, Eye, Pencil, Plus, Search, Sparkles, Trash2, XCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import Pager from '../../components/ui/Pager.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import { todayISO } from '../../lib/dates.js';

const DAY = 864e5;
const CATEGORIES = [['DOCUMENTS', 'Documents'], ['ACCESS', 'Access & accounts'], ['EQUIPMENT', 'Equipment'], ['TRAINING', 'Training'], ['ADMIN', 'Admin'], ['OTHER', 'Other']];
const OWNERS = [['HR', 'HR'], ['MANAGER', 'Manager'], ['EMPLOYEE', 'New hire']];
const PLAN_STYLE = { IN_PROGRESS: ['In progress', 'bg-amber-50 text-amber-700'], COMPLETED: ['Completed', 'bg-emerald-50 text-emerald-700'], CANCELLED: ['Cancelled', 'bg-slate-100 text-slate-500'] };
const PHASES = ['Before joining', 'Day one', 'First week', 'First month', 'Later'];
const label = (k, list) => list.find(([v]) => v === k)?.[1] ?? k;

// Phase from the due date relative to the joining date. Keeps the same rules the template uses.
const dayOffset = (due, joining) => Math.round((new Date(due).getTime() - new Date(joining).getTime()) / DAY);
const phaseOf = (offset) => (offset < 0 ? 0 : offset === 0 ? 1 : offset <= 7 ? 2 : offset <= 30 ? 3 : 4);
const phaseFromDays = (d) => PHASES[phaseOf(d)];
const daysUntil = (date) => Math.round((new Date(date).getTime() - new Date(`${todayISO()}T00:00:00Z`).getTime()) / DAY);
const shortDate = (d) => fmtDate(d);

function Progress({ percent, className = '' }) {
  return <div className={`h-2 w-full overflow-hidden rounded-full bg-slate-100 ${className}`}><div className="h-2 rounded-full bg-brand-600 transition-[width] duration-500" style={{ width: `${percent}%` }} /></div>;
}

function Stat({ label: l, value, tone = 'text-slate-900' }) {
  return <div className="card p-4"><p className="text-xs text-slate-500">{l}</p><p className={`mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</p></div>;
}

// ---------- task editor (HR): reassign owner, move due date
function TaskEditor({ item, joining, onClose, onDone }) {
  const toast = useToast();
  const [owner, setOwner] = useState(null);
  const [due, setDue] = useState(item.dueDate.slice(0, 10));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = {};
    if (owner) body.ownerUserId = owner.user?.id ?? null;
    if (due !== item.dueDate.slice(0, 10)) body.dueDate = due;
    if (!Object.keys(body).length) { onClose(); return; }
    if (owner && !owner.user) { setError('That person does not have a login, so they cannot own a task.'); setBusy(false); return; }
    try { await api(`/onboarding/items/${item.id}`, { method: 'PATCH', body }); toast.success('Task updated'); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Edit task" onClose={onClose} size="sm">
      <form onSubmit={save} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="text-sm font-medium text-slate-800">{item.title}</p>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Due date</span>
          <input type="date" value={due} onChange={(e) => setDue(e.target.value)} className={inputCls} />
          {joining && <span className="mt-1 block text-xs text-slate-400">{phaseFromDays(dayOffset(due, joining))} · {Math.abs(dayOffset(due, joining))} days {dayOffset(due, joining) < 0 ? 'before' : 'after'} joining</span>}
        </label>
        <div className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Owner</span>
          <p className="mb-2 text-xs text-slate-500">Currently: {item.ownerName ?? `${label(item.ownerRole, OWNERS)} (no named person)`}</p>
          <ManagerPicker value={owner} onChange={setOwner} />
          <span className="mt-1 block text-xs text-slate-400">Pick someone to reassign this task. Leave empty to keep it as is.</span>
        </div>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- one plan's checklist, grouped by phase
function PlanBody({ plan, onChange, admin }) {
  const { user } = useAuth();
  const toast = useToast();
  const [editing, setEditing] = useState(null);
  const [collapsed, setCollapsed] = useState({});
  const joining = plan.employee?.joiningDate;
  const cancelled = plan.status === 'CANCELLED';
  const canEdit = (i) => !cancelled && (admin || i.ownerUserId === user.id);

  const setStatus = async (item, status) => {
    try { await api(`/onboarding/items/${item.id}`, { method: 'PATCH', body: { status } }); onChange?.(); }
    catch (e) { toast.error(e.message); }
  };
  const groups = useMemo(() => {
    const g = PHASES.map((name) => ({ name, items: [] }));
    for (const i of plan.items) g[joining ? phaseOf(dayOffset(i.dueDate, joining)) : 2].items.push(i);
    return g.filter((x) => x.items.length);
  }, [plan.items, joining]);

  const p = plan.progress;
  const overdue = plan.items.filter((i) => i.overdue).length;

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Progress" value={`${p.percent}%`} tone="text-brand-700" />
        <Stat label="Done" value={p.done + p.skipped} />
        <Stat label="Open" value={p.open} />
        <Stat label="Overdue" value={overdue} tone={overdue ? 'text-rose-600' : 'text-slate-900'} />
      </div>
      <Progress percent={p.percent} />

      {groups.length === 0 && <p className="py-6 text-center text-sm text-slate-400">No tasks are assigned to you in this plan.</p>}
      {groups.map((g) => {
        const done = g.items.filter((i) => i.status !== 'PENDING').length;
        const isOpen = !collapsed[g.name];
        return (
          <section key={g.name} className="card overflow-hidden">
            <button onClick={() => setCollapsed((c) => ({ ...c, [g.name]: !c[g.name] }))} className="flex w-full items-center justify-between gap-3 bg-slate-50/70 px-4 py-2.5 text-left" aria-expanded={isOpen}>
              <span className="text-sm font-semibold text-slate-800">{g.name}</span>
              <span className="flex items-center gap-3 text-xs text-slate-500"><span className="tabular-nums">{done}/{g.items.length}</span><span className="w-20"><Progress percent={Math.round((done / g.items.length) * 100)} /></span></span>
            </button>
            {isOpen && (
              <ul className="divide-y divide-slate-100">
                {g.items.map((i) => {
                  const finished = i.status !== 'PENDING';
                  return (
                    <li key={i.id} className={`flex items-start gap-3 px-4 py-3 ${finished ? 'bg-slate-50/40' : ''}`}>
                      <button disabled={!canEdit(i)} onClick={() => setStatus(i, finished ? 'PENDING' : 'DONE')} className="mt-0.5 shrink-0 text-slate-300 hover:text-emerald-600 disabled:cursor-default disabled:hover:text-slate-300"
                        aria-label={finished ? `Reopen ${i.title}` : `Mark ${i.title} done`}>
                        {finished ? <CheckCircle2 size={20} className="text-emerald-600" /> : <Circle size={20} />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className={`text-sm font-medium ${finished ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{i.title}</p>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {label(i.category, CATEGORIES)} · {i.ownerUserId === user.id ? 'You' : (i.ownerName ?? label(i.ownerRole, OWNERS))} · due <span className="tabular-nums">{shortDate(i.dueDate)}</span>
                          {i.overdue && <span className="ml-2 rounded bg-rose-50 px-1.5 py-0.5 font-medium text-rose-700">Overdue</span>}
                          {i.status === 'SKIPPED' && <span className="ml-2 text-slate-400">Skipped</span>}
                        </p>
                        {i.description && <p className="mt-1 text-xs text-slate-400">{i.description}</p>}
                        {i.note && <p className="mt-1 text-xs italic text-slate-500">Note: {i.note}</p>}
                      </div>
                      {canEdit(i) && (
                        <div className="flex shrink-0 items-center gap-1">
                          {!finished && <button onClick={() => setStatus(i, 'SKIPPED')} className="btn btn-ghost btn-sm">Skip</button>}
                          {admin && <button onClick={() => setEditing(i)} className="icon-btn h-8 w-8" aria-label={`Edit ${i.title}`}><Pencil size={14} /></button>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        );
      })}
      {editing && <TaskEditor item={editing} joining={joining} onClose={() => setEditing(null)} onDone={() => { setEditing(null); onChange?.(); }} />}
    </div>
  );
}

// ---------- HR: plan detail modal
function PlanModal({ planId, onClose, onChanged }) {
  const toast = useToast();
  const { can } = useAuth();
  const [plan, setPlan] = useState(null);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api(`/onboarding/plans/${planId}`).then(setPlan).catch((e) => toast.error(e.message)), [planId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const cancel = async () => {
    setBusy(true);
    try { await api(`/onboarding/plans/${planId}/cancel`, { method: 'POST' }); toast.success('Plan cancelled'); setConfirm(false); load(); onChanged?.(); }
    catch (e) { toast.error(e.message); setConfirm(false); } finally { setBusy(false); }
  };
  return (
    <Modal title={plan ? `Onboarding · ${fullName(plan.employee)}` : 'Onboarding'} onClose={onClose} size="xl">
      {!plan ? <p className="loading">Loading…</p> : (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <Avatar name={fullName(plan.employee)} seed={plan.employee.id} employeeId={plan.employee.id} size="md" />
            <div className="min-w-0 flex-1">
              <p className="font-medium text-slate-900">{plan.employee.employeeCode} · {plan.template.name}</p>
              <p className="text-xs text-slate-500">Joins {shortDate(plan.employee.joiningDate)}{plan.employee.manager && ` · reports to ${fullName(plan.employee.manager)}`}</p>
              {plan.source && <p className="mt-0.5 text-xs text-brand-700">Hired from {plan.source.opening} · {plan.source.candidate}{plan.source.source && ` · found via ${plan.source.source}`}</p>}
            </div>
            <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${PLAN_STYLE[plan.status][1]}`}>{PLAN_STYLE[plan.status][0]}</span>
            {can('onboarding.manage') && plan.status === 'IN_PROGRESS' && <button onClick={() => setConfirm(true)} className="btn btn-outline-danger btn-sm"><XCircle size={13} /> Cancel plan</button>}
          </div>
          <PlanBody plan={plan} admin onChange={() => { load(); onChanged?.(); }} />
        </div>
      )}
      {confirm && <ConfirmDialog title="Cancel onboarding" confirmLabel="Cancel plan" busy={busy} onConfirm={cancel} onCancel={() => setConfirm(false)}
        message="Task owners will no longer be able to update this checklist. You can start a new plan afterwards." />}
    </Modal>
  );
}

// ---------- HR: start a plan
function StartModal({ templates, onClose, onDone }) {
  const toast = useToast();
  const [emp, setEmp] = useState(null);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const tpl = templates.find((t) => t.id === templateId);
  const preview = useMemo(() => {
    if (!tpl) return [];
    const counts = {};
    for (const t of tpl.tasks) { const p = phaseFromDays(t.dueDays); counts[p] = (counts[p] ?? 0) + 1; }
    return PHASES.filter((p) => counts[p]).map((p) => `${p} · ${counts[p]}`);
  }, [tpl]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/onboarding/plans', { method: 'POST', body: { employeeId: emp.id, templateId } }); toast.success('Onboarding started'); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Start onboarding" onClose={onClose} size="md">
      <form onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Who is joining?</span><ManagerPicker value={emp} onChange={setEmp} />
          {emp && <p className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><CalendarDays size={13} /> Joining {shortDate(emp.joiningDate)} · due dates are counted from this day</p>}</div>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Checklist</span>
          <select required value={templateId} onChange={(e) => setTemplateId(e.target.value)} className={inputCls}>{templates.map((t) => <option key={t.id} value={t.id}>{t.name} · {t.tasks.length} tasks</option>)}</select>
          {preview.length > 0 && <span className="mt-2 flex flex-wrap gap-1.5">{preview.map((p) => <span key={p} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{p}</span>)}</span>}
        </label>
        <p className="text-xs text-slate-400">Tasks are assigned automatically to HR, the reporting manager and the new hire.</p>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy || !emp || !templateId} className="btn btn-primary">{busy ? 'Starting…' : 'Start onboarding'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- HR: plans list
function PlansPanel() {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [templates, setTemplates] = useState([]);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [onlyOverdue, setOnlyOverdue] = useState(false);
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [starting, setStarting] = useState(false);
  useEffect(() => { api('/onboarding/templates').then((t) => setTemplates(t.filter((x) => x.isActive))).catch(() => {}); }, []);
  useEffect(() => { setPage(1); }, [status, q]);
  const load = useCallback(() => {
    const p = new URLSearchParams({ page, limit: 15 });
    if (status) p.set('status', status);
    if (q) p.set('q', q);
    api(`/onboarding/plans?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [page, status, q]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 220); return () => clearTimeout(t); }, [load]);

  const rows = onlyOverdue ? data.items.filter((p) => p.overdue > 0) : data.items;
  const active = data.items.filter((p) => p.status === 'IN_PROGRESS').length;
  const needsAttention = data.items.filter((p) => p.overdue > 0).length;
  const pages = Math.max(1, Math.ceil(data.total / 15));

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Onboarding now" value={active} />
        <Stat label="Need attention" value={needsAttention} tone={needsAttention ? 'text-rose-600' : 'text-slate-900'} />
        <Stat label="Templates ready" value={templates.length} />
      </div>
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <div className="relative min-w-[13rem] flex-1"><Search size={15} className="absolute left-3 top-2.5 text-slate-400" /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by name or ID" className={`${inputCls} pl-9`} aria-label="Search plans" /></div>
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Status">
          {[['', 'All'], ['IN_PROGRESS', 'In progress'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']].map(([v, l]) => (
            <button key={v || 'all'} role="tab" aria-selected={status === v} onClick={() => setStatus(v)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${status === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{l}</button>
          ))}
        </div>
        <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600"><input type="checkbox" checked={onlyOverdue} onChange={(e) => setOnlyOverdue(e.target.checked)} /> Overdue only</label>
        <button disabled={!templates.length} onClick={() => setStarting(true)} className="btn btn-primary ml-auto"><Plus size={16} /> Start onboarding</button>
      </div>
      {!templates.length && <p className="rounded-lg bg-amber-50 px-4 py-2.5 text-sm text-amber-800">Create an active checklist in the Templates tab before starting onboarding.</p>}

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['New joiner', 'Checklist', 'Joins', 'Progress', 'Overdue', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={7} className="px-4 py-12 text-center text-sm text-slate-400">{onlyOverdue ? 'Nothing overdue. Well done.' : 'No onboarding plans yet.'}</td></tr>}
            {rows.map((p) => {
              const until = daysUntil(p.employee.joiningDate);
              return (
                <tr key={p.id} onClick={() => setOpen(p.id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50/70">
                  <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar name={fullName(p.employee)} seed={p.employee.id} employeeId={p.employee.id} size="sm" /><div><p className="font-medium text-slate-900">{fullName(p.employee)}</p><p className="text-xs text-slate-400">{p.employee.employeeCode}</p></div></div></td>
                  <td className="px-4 py-3 text-slate-600">{p.template.name}</td>
                  <td className="px-4 py-3"><p className="tabular-nums text-slate-700">{shortDate(p.employee.joiningDate)}</p><p className="text-xs text-slate-400">{p.status === 'IN_PROGRESS' ? (until > 0 ? `in ${until} days` : until === 0 ? 'today' : 'joined') : ''}</p></td>
                  <td className="px-4 py-3"><div className="flex min-w-[8rem] items-center gap-2"><Progress percent={p.progress.percent} className="flex-1" /><span className="w-9 text-right text-xs tabular-nums text-slate-500">{p.progress.percent}%</span></div></td>
                  <td className="px-4 py-3">{p.overdue ? <span className="rounded bg-rose-50 px-2 py-0.5 text-xs font-medium text-rose-700">{p.overdue}</span> : <span className="text-slate-300">—</span>}</td>
                  <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_STYLE[p.status][1]}`}>{PLAN_STYLE[p.status][0]}</span></td>
                  <td className="px-4 py-3 text-right"><Eye size={15} className="inline text-slate-400" /></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {data.total > 15 && <div className="flex justify-end"><Pager page={page} pages={pages} onChange={setPage} /></div>}
      {open && <PlanModal planId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {starting && <StartModal templates={templates} onClose={() => setStarting(false)} onDone={() => { setStarting(false); load(); }} />}
    </div>
  );
}

// ---------- HR: templates
function TemplateEditor({ template, onClose, onDone }) {
  const toast = useToast();
  const blank = { title: '', description: '', category: 'ADMIN', ownerRole: 'HR', dueDays: 0 };
  const [v, setV] = useState({
    name: template?.name ?? '', description: template?.description ?? '', isActive: template?.isActive ?? true,
    tasks: template?.tasks?.map((t) => ({ title: t.title, description: t.description ?? '', category: t.category, ownerRole: t.ownerRole, dueDays: t.dueDays })) ?? [{ ...blank, title: 'Sign offer letter', category: 'DOCUMENTS', dueDays: -2 }],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setTask = (i, k, val) => setV((s) => ({ ...s, tasks: s.tasks.map((t, j) => (j === i ? { ...t, [k]: val } : t)) }));
  const move = (i, d) => setV((s) => { const t = [...s.tasks]; const j = i + d; if (j < 0 || j >= t.length) return s; [t[i], t[j]] = [t[j], t[i]]; return { ...s, tasks: t }; });
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = { name: v.name.trim(), description: v.description.trim() || null, isActive: v.isActive,
      tasks: v.tasks.map((t) => ({ ...t, title: t.title.trim(), description: t.description.trim() || null, dueDays: Number(t.dueDays) })) };
    try {
      await api(template ? `/onboarding/templates/${template.id}` : '/onboarding/templates', { method: template ? 'PATCH' : 'POST', body });
      toast.success('Checklist saved'); onDone();
    } catch (err) { setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={template ? 'Edit checklist' : 'New checklist'} onClose={onClose} size="xl">
      <form onSubmit={submit} className="space-y-5">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Name</span><input required maxLength={100} value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} placeholder="e.g. Engineering joiners" /></label>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} /> Available for new plans</label>
        </div>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Description</span><input maxLength={300} value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} className={inputCls} /></label>

        <div className="space-y-2">
          <div className="hidden grid-cols-[1fr_9rem_9rem_7rem_auto] gap-2 px-1 text-[11px] font-semibold uppercase tracking-wide text-slate-500 md:grid"><span>Task</span><span>Owner</span><span>Category</span><span>Days from joining</span><span /></div>
          {v.tasks.map((t, i) => (
            <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-3 md:grid-cols-[1fr_9rem_9rem_7rem_auto] md:items-center md:border-0 md:p-1 md:pl-1">
              <input required placeholder="Task" value={t.title} onChange={(e) => setTask(i, 'title', e.target.value)} className={inputCls} aria-label={`Task ${i + 1} title`} />
              <select value={t.ownerRole} onChange={(e) => setTask(i, 'ownerRole', e.target.value)} className={inputCls} aria-label="Owner">{OWNERS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              <select value={t.category} onChange={(e) => setTask(i, 'category', e.target.value)} className={inputCls} aria-label="Category">{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
              <label className="flex flex-col"><input type="number" min="-60" max="365" value={t.dueDays} onChange={(e) => setTask(i, 'dueDays', e.target.value)} className={inputCls} aria-label="Days from joining" />
                <span className="mt-0.5 text-[11px] text-slate-400">{phaseFromDays(Number(t.dueDays) || 0)}</span></label>
              <div className="flex items-center gap-1 justify-self-end">
                <button type="button" onClick={() => move(i, -1)} disabled={i === 0} className="icon-btn h-8 w-8 disabled:opacity-30" aria-label="Move up"><ArrowUp size={14} /></button>
                <button type="button" onClick={() => move(i, 1)} disabled={i === v.tasks.length - 1} className="icon-btn h-8 w-8 disabled:opacity-30" aria-label="Move down"><ArrowDown size={14} /></button>
                <button type="button" onClick={() => setV({ ...v, tasks: v.tasks.filter((_, j) => j !== i) })} disabled={v.tasks.length === 1} className="icon-btn h-8 w-8 hover:bg-red-50 hover:text-red-600 disabled:opacity-30" aria-label="Remove task"><Trash2 size={14} /></button>
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setV({ ...v, tasks: [...v.tasks, { ...blank }] })} className="btn btn-secondary btn-sm"><Plus size={13} /> Add task</button>
        <p className="text-xs text-slate-400">Negative days are before joining, 0 is the first day. Phases are worked out from these numbers. Changing a checklist does not alter plans already started.</p>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save checklist'}</button></div>
      </form>
    </Modal>
  );
}

function TemplatesPanel() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => api('/onboarding/templates').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const open = (t) => api(`/onboarding/templates/${t.id}`).then(setEditing).catch((e) => toast.error(e.message));
  const duplicate = async (t) => {
    try { await api(`/onboarding/templates/${t.id}/duplicate`, { method: 'POST' }); toast.success('Copied. The copy starts inactive until you review it.'); load(); }
    catch (e) { toast.error(e.message); }
  };
  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Checklists are reusable. Plans copy them when started, so later edits never change joiners already on a plan.</p>
        <button onClick={() => setEditing({})} className="btn btn-primary shrink-0"><Plus size={16} /> New checklist</button>
      </div>
      {!items ? <p className="loading">Loading…</p> : items.length === 0 ? (
        <div className="card px-6 py-14 text-center"><Sparkles size={26} className="mx-auto mb-3 text-brand-500" /><p className="font-medium text-slate-800">No checklists yet</p><p className="mt-1 text-sm text-slate-500">Create one for each kind of joiner: engineers, interns, sales.</p></div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {items.map((t) => {
            const phases = {};
            for (const x of t.tasks) phases[phaseFromDays(x.dueDays)] = (phases[phaseFromDays(x.dueDays)] ?? 0) + 1;
            return (
              <article key={t.id} className="card flex flex-col p-5">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold text-slate-900">{t.name}</h3>
                  <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium ${t.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'}`}>{t.isActive ? 'Active' : 'Draft'}</span>
                </div>
                {t.description && <p className="mt-1 line-clamp-2 text-xs text-slate-500">{t.description}</p>}
                <p className="mt-3 text-sm tabular-nums text-slate-600">{t.tasks.length} tasks · used by {t._count.plans} {t._count.plans === 1 ? 'plan' : 'plans'}</p>
                <div className="mt-3 flex flex-wrap gap-1.5">{PHASES.filter((p) => phases[p]).map((p) => <span key={p} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{p} · {phases[p]}</span>)}</div>
                <div className="mt-auto flex gap-2 pt-5">
                  <button onClick={() => open(t)} className="btn btn-secondary btn-sm flex-1"><Pencil size={13} /> Edit</button>
                  <button onClick={() => duplicate(t)} className="btn btn-secondary btn-sm"><Copy size={13} /> Duplicate</button>
                </div>
              </article>
            );
          })}
        </div>
      )}
      {editing && <TemplateEditor template={editing.id ? editing : null} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
    </div>
  );
}

// ---------- owner: my tasks, grouped by when they are due
function MyTasks() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [scope, setScope] = useState('open');
  const load = useCallback(() => api(`/onboarding/items/mine?scope=${scope}`).then(setItems).catch((e) => toast.error(e.message)), [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const setStatus = async (i, status) => { try { await api(`/onboarding/items/${i.id}`, { method: 'PATCH', body: { status } }); load(); } catch (e) { toast.error(e.message); } };

  const buckets = useMemo(() => {
    const today = new Date(`${todayISO()}T00:00:00Z`).getTime();
    const b = { Overdue: [], Today: [], 'This week': [], Later: [], Finished: [] };
    for (const i of items ?? []) {
      if (i.status !== 'PENDING') { b.Finished.push(i); continue; }
      const d = Math.round((new Date(i.dueDate).getTime() - today) / DAY);
      (d < 0 ? b.Overdue : d === 0 ? b.Today : d <= 7 ? b['This week'] : b.Later).push(i);
    }
    return b;
  }, [items]);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">Tasks you own across all onboarding plans.</p>
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Scope">
          {[['open', 'Open'], ['all', 'All']].map(([k, l]) => <button key={k} role="tab" aria-selected={scope === k} onClick={() => setScope(k)} className={`rounded-md px-3 py-1.5 text-xs font-medium ${scope === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{l}</button>)}
        </div>
      </div>
      {!items ? <p className="loading">Loading…</p> : items.length === 0 ? (
        <div className="card px-6 py-14 text-center"><CheckCircle2 size={26} className="mx-auto mb-3 text-emerald-500" /><p className="font-medium text-slate-800">Nothing to do right now</p></div>
      ) : Object.entries(buckets).filter(([, v]) => v.length).map(([name, list]) => (
        <section key={name} className="space-y-2">
          <h2 className={`text-xs font-semibold uppercase tracking-wide ${name === 'Overdue' ? 'text-rose-600' : 'text-slate-500'}`}>{name} · {list.length}</h2>
          <ul className="card divide-y divide-slate-100 overflow-hidden">
            {list.map((i) => (
              <li key={i.id} className="flex items-center gap-3 px-4 py-3">
                <button onClick={() => setStatus(i, i.status === 'PENDING' ? 'DONE' : 'PENDING')} className="shrink-0 text-slate-300 hover:text-emerald-600" aria-label={i.status === 'PENDING' ? `Mark ${i.title} done` : `Reopen ${i.title}`}>
                  {i.status === 'PENDING' ? <Circle size={20} /> : <CheckCircle2 size={20} className="text-emerald-600" />}
                </button>
                <div className="min-w-0 flex-1">
                  <p className={`truncate text-sm font-medium ${i.status !== 'PENDING' ? 'text-slate-400 line-through' : 'text-slate-900'}`}>{i.title}</p>
                  <p className="truncate text-xs text-slate-500">{i.employee} · {i.employeeCode} · due <span className="tabular-nums">{shortDate(i.dueDate)}</span></p>
                </div>
                {i.overdue && <span className="shrink-0 rounded bg-rose-50 px-1.5 py-0.5 text-[11px] font-medium text-rose-700">Overdue</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

// ---------- new hire: welcome and their own checklist
function MyOnboarding() {
  const toast = useToast();
  const { user } = useAuth();
  const [plan, setPlan] = useState(undefined);
  const load = useCallback(() => api('/onboarding/plans/mine').then(setPlan).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  if (plan === undefined) return <p className="loading">Loading…</p>;
  if (!plan) return <div className="card px-6 py-14 text-center text-sm text-slate-500">You do not have an onboarding checklist.</div>;
  const until = daysUntil(plan.employee.joiningDate);
  const first = plan.employee.firstName ?? user.email.split('@')[0];
  return (
    <div className="space-y-5">
      <section className="card relative overflow-hidden p-6">
        <div className="absolute inset-0 -z-0 bg-gradient-to-br from-brand-50 via-white to-brand-100" aria-hidden="true" />
        <div className="relative flex flex-wrap items-center gap-5">
          <Sparkles size={28} className="text-brand-600" />
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-semibold text-slate-900">{until > 0 ? `Welcome! You start in ${until} day${until === 1 ? '' : 's'}.` : until === 0 ? 'Welcome to your first day!' : `Welcome aboard, ${first}.`}</h2>
            <p className="mt-1 text-sm text-slate-600">Work through your checklist at your own pace. HR and your manager can see your progress.</p>
          </div>
          <div className="w-full sm:w-48"><div className="mb-1 flex justify-between text-xs text-slate-500"><span>Progress</span><span className="tabular-nums">{plan.progress.percent}%</span></div><Progress percent={plan.progress.percent} /></div>
        </div>
      </section>
      <PlanBody plan={plan} admin={false} onChange={load} />
    </div>
  );
}

export default function Onboarding() {
  const { can } = useAuth();
  const tabs = [
    can('onboarding.manage') && 'Plans',
    can('onboarding.manage') && 'Templates',
    can('onboarding.self') && 'My onboarding',
    can('onboarding.self') && 'My tasks',
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to Onboarding.</p>;
  const current = tabs.includes(tab) ? tab : tabs[0];
  const sub = { Plans: 'Every new joiner, where they are, and what is overdue.', Templates: 'Reusable checklists for each kind of joiner.', 'My onboarding': 'Your checklist for joining.', 'My tasks': 'What you need to do for others.' }[current];
  return (
    <div className="w-full space-y-5">
      <header><h1 className="page-title">Onboarding</h1><p className="page-subtitle">{sub}</p></header>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Onboarding sections">
        {tabs.map((t) => <button key={t} role="tab" aria-selected={current === t} onClick={() => setTab(t)} className={`tab ${current === t ? 'tab-active' : ''}`}>{t}</button>)}
      </nav>
      {current === 'Plans' && <PlansPanel />}
      {current === 'Templates' && <TemplatesPanel />}
      {current === 'My onboarding' && <MyOnboarding />}
      {current === 'My tasks' && <MyTasks />}
    </div>
  );
}
