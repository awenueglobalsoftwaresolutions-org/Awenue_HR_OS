import { useCallback, useEffect, useState } from 'react';
import { ClipboardCheck, Eye, Plus, Search, Trash2, XCircle } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader.jsx';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

const CATEGORIES = ['DOCUMENTS', 'ACCESS', 'EQUIPMENT', 'TRAINING', 'ADMIN', 'OTHER'];
const OWNERS = [['HR', 'HR'], ['MANAGER', 'Reporting manager'], ['EMPLOYEE', 'New hire']];
const label = (s) => s.charAt(0) + s.slice(1).toLowerCase().replace('_', ' ');
const PLAN_STYLE = { IN_PROGRESS: 'bg-amber-50 text-amber-700', COMPLETED: 'bg-green-50 text-green-700', CANCELLED: 'bg-slate-100 text-slate-500' };
const PLAN_LABEL = { IN_PROGRESS: 'In progress', COMPLETED: 'Completed', CANCELLED: 'Cancelled' };

function Bar({ percent }) {
  return <div className="h-2 w-full min-w-24 rounded bg-slate-100"><div className="h-2 rounded bg-brand-600" style={{ width: `${percent}%` }} /></div>;
}

// Shared checklist: shows status controls only for tasks the viewer may update.
function PlanView({ plan, onChange }) {
  const { user, can } = useAuth();
  const toast = useToast();
  const editable = (i) => plan.status !== 'CANCELLED' && (can('onboarding.manage') || i.ownerUserId === user.id);
  const setStatus = async (item, status) => {
    try { await api(`/onboarding/items/${item.id}`, { method: 'PATCH', body: { status } }); onChange?.(); } catch (e) { toast.error(e.message); }
  };
  const p = plan.progress;
  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <Bar percent={p.percent} />
        <span className="shrink-0 text-sm tabular-nums text-slate-600">{p.percent}%</span>
      </div>
      <p className="text-sm text-slate-500">{p.done} done · {p.open} open · {p.skipped} skipped</p>
      <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
        {plan.items.map((i) => (
          <li key={i.id} className={`flex flex-wrap items-start justify-between gap-3 px-4 py-3 text-sm ${i.status !== 'PENDING' ? 'bg-slate-50/60' : ''}`}>
            <div className="min-w-0 flex-1">
              <p className={`font-medium ${i.status !== 'PENDING' ? 'text-slate-400 line-through' : ''}`}>{i.title}</p>
              <p className="mt-0.5 text-xs text-slate-500">
                {label(i.category)} · {OWNERS.find(([k]) => k === i.ownerRole)?.[1]} · due {fmtDate(i.dueDate)}
                {i.overdue && <span className="ml-2 font-medium text-red-600">overdue</span>}
                {i.status !== 'PENDING' && <span className="ml-2">{label(i.status)}</span>}
              </p>
              {i.description && <p className="mt-1 text-xs text-slate-400">{i.description}</p>}
              {i.note && <p className="mt-1 text-xs italic text-slate-500">Note: {i.note}</p>}
            </div>
            {editable(i) && (
              <div className="flex shrink-0 gap-2">
                {i.status === 'PENDING' ? (
                  <>
                    <button onClick={() => setStatus(i, 'DONE')} className="btn btn-secondary btn-sm text-green-700">Mark done</button>
                    <button onClick={() => setStatus(i, 'SKIPPED')} className="btn btn-secondary btn-sm text-slate-600">Skip</button>
                  </>
                ) : (
                  <button onClick={() => setStatus(i, 'PENDING')} className="btn btn-secondary btn-sm text-slate-600">Reopen</button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      {!plan.items.length && <p className="text-sm text-slate-400">No tasks are assigned to you in this plan.</p>}
    </div>
  );
}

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
    <Modal title={plan ? `Onboarding · ${fullName(plan.employee)}` : 'Onboarding'} onClose={onClose} size="lg">
      {!plan ? <p className="loading">Loading…</p> : (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-sm text-slate-500">
            <span>{plan.employee.employeeCode} · {plan.template.name}</span>
            <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_STYLE[plan.status]}`}>{PLAN_LABEL[plan.status]}</span>
          </div>
          <PlanView plan={plan} onChange={() => { load(); onChanged?.(); }} />
          {can('onboarding.manage') && plan.status === 'IN_PROGRESS' && (
            <div className="flex justify-end">
              <button onClick={() => setConfirm(true)} className="btn btn-outline-danger"><XCircle size={15} /> Cancel plan</button>
            </div>
          )}
        </div>
      )}
      {confirm && <ConfirmDialog title="Cancel onboarding" confirmLabel="Cancel plan" busy={busy} onConfirm={cancel} onCancel={() => setConfirm(false)}
        message="Cancel this onboarding plan? Task owners will no longer be able to update it. You can start a new plan afterwards." />}
    </Modal>
  );
}

function StartModal({ templates, onClose, onDone }) {
  const toast = useToast();
  const [emp, setEmp] = useState(null);
  const [templateId, setTemplateId] = useState(templates[0]?.id ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api('/onboarding/plans', { method: 'POST', body: { employeeId: emp.id, templateId } }); toast.success('Onboarding started'); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Start onboarding" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div><span className="mb-1 block text-sm text-slate-600">Employee *</span><ManagerPicker value={emp} onChange={setEmp} /></div>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Template *</span>
          <select required value={templateId} onChange={(e) => setTemplateId(e.target.value)} className={inputCls}>
            {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select></label>
        <p className="text-xs text-slate-400">Due dates are calculated from the employee's joining date. Tasks are assigned to HR, the reporting manager and the new hire.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy || !emp || !templateId} className="btn btn-primary">{busy ? 'Starting…' : 'Start'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PlansPanel() {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [templates, setTemplates] = useState([]);
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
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
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  const pages = Math.max(1, Math.ceil(data.total / 15));
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search employee…" className={`${inputCls} w-64 pl-9`} /></div>
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-44`}>
          <option value="">All statuses</option>
          {Object.entries(PLAN_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <button disabled={!templates.length} onClick={() => setStarting(true)} className="btn btn-primary ml-auto">
          <Plus size={16} /> Start onboarding
        </button>
      </div>
      {!templates.length && <p className="text-sm text-slate-500">Create an active template in the Templates tab before starting onboarding.</p>}
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Employee', 'Template', 'Progress', 'Overdue', 'Status', 'Started', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No onboarding plans yet.</td></tr>}
            {data.items.map((p) => (
              <tr key={p.id} onClick={() => setOpen(p.id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3"><p className="font-medium">{fullName(p.employee)}</p><p className="text-xs text-slate-400">{p.employee.employeeCode}</p></td>
                <td className="px-4 py-3 text-slate-600">{p.template.name}</td>
                <td className="px-4 py-3"><div className="flex items-center gap-2"><Bar percent={p.progress.percent} /><span className="text-xs tabular-nums text-slate-500">{p.progress.done + p.progress.skipped}/{p.progress.total}</span></div></td>
                <td className={`px-4 py-3 ${p.overdue ? 'font-medium text-red-600' : 'text-slate-400'}`}>{p.overdue || '—'}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_STYLE[p.status]}`}>{PLAN_LABEL[p.status]}</span></td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(p.startedAt)}</td>
                <td className="px-4 py-3 text-right"><Eye size={15} className="inline text-slate-400" /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} plans</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
      {open && <PlanModal planId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {starting && <StartModal templates={templates} onClose={() => setStarting(false)} onDone={() => { setStarting(false); load(); }} />}
    </div>
  );
}

function TemplateEditor({ template, onClose, onDone }) {
  const toast = useToast();
  const blank = { title: '', description: '', category: 'ADMIN', ownerRole: 'HR', dueDays: 0 };
  const [v, setV] = useState({
    name: template?.name ?? '', description: template?.description ?? '', isActive: template?.isActive ?? true,
    tasks: template?.tasks?.map((t) => ({ title: t.title, description: t.description ?? '', category: t.category, ownerRole: t.ownerRole, dueDays: t.dueDays })) ?? [{ ...blank }],
  });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const setTask = (i, k, val) => setV((s) => ({ ...s, tasks: s.tasks.map((t, j) => (j === i ? { ...t, [k]: val } : t)) }));
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const body = {
      name: v.name.trim(), description: v.description.trim() || null, isActive: v.isActive,
      tasks: v.tasks.map((t) => ({ ...t, title: t.title.trim(), description: t.description.trim() || null, dueDays: Number(t.dueDays) })),
    };
    try {
      await api(template ? `/onboarding/templates/${template.id}` : '/onboarding/templates', { method: template ? 'PATCH' : 'POST', body });
      toast.success('Template saved'); onDone();
    } catch (err) { setError(err.details?.map((d) => `${d.path}: ${d.message}`).join('; ') || err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={template ? 'Edit template' : 'New template'} onClose={onClose} size="lg">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Name *</span><input required value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} className={inputCls} /></label>
          <label className="flex items-end gap-2 pb-2 text-sm"><input type="checkbox" checked={v.isActive} onChange={(e) => setV({ ...v, isActive: e.target.checked })} /> Active</label>
        </div>
        <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
          {v.tasks.map((t, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-slate-200 p-3">
              <div className="flex items-start gap-2">
                <input required placeholder="Task title" value={t.title} onChange={(e) => setTask(i, 'title', e.target.value)} className={`${inputCls} flex-1`} />
                <button type="button" disabled={v.tasks.length === 1} onClick={() => setV({ ...v, tasks: v.tasks.filter((_, j) => j !== i) })} className="rounded p-2 text-red-500 hover:bg-red-50 disabled:opacity-30" aria-label="Remove task"><Trash2 size={15} /></button>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <select value={t.category} onChange={(e) => setTask(i, 'category', e.target.value)} className={inputCls}>{CATEGORIES.map((c) => <option key={c} value={c}>{label(c)}</option>)}</select>
                <select value={t.ownerRole} onChange={(e) => setTask(i, 'ownerRole', e.target.value)} className={inputCls}>{OWNERS.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
                <input type="number" min="-60" max="365" value={t.dueDays} onChange={(e) => setTask(i, 'dueDays', e.target.value)} title="Days from joining date (negative = before joining)" className={inputCls} />
              </div>
            </div>
          ))}
        </div>
        <button type="button" onClick={() => setV({ ...v, tasks: [...v.tasks, { ...blank }] })} className="flex items-center gap-2 text-sm text-brand-700 hover:underline"><Plus size={14} /> Add task</button>
        <p className="text-xs text-slate-400">Due days count from the joining date: -2 means two days before joining, 3 means three days after. Editing a template does not change plans already started.</p>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save template'}</button>
        </div>
      </form>
    </Modal>
  );
}

function TemplatesPanel() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [editing, setEditing] = useState(null); // null | {} (new) | template
  const load = useCallback(() => api('/onboarding/templates').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const open = (t) => api(`/onboarding/templates/${t.id}`).then(setEditing).catch((e) => toast.error(e.message));
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button onClick={() => setEditing({})} className="btn btn-primary"><Plus size={16} /> New template</button></div>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Name', 'Tasks', 'Plans', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!items && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {items?.length === 0 && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400">No templates yet.</td></tr>}
            {items?.map((t) => (
              <tr key={t.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium">{t.name}{t.description && <p className="text-xs font-normal text-slate-400">{t.description}</p>}</td>
                <td className="px-4 py-3">{t.tasks.length}</td>
                <td className="px-4 py-3 text-slate-500">{t._count.plans}</td>
                <td className="px-4 py-3">{t.isActive ? <span className="text-green-700">Active</span> : <span className="text-slate-400">Inactive</span>}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => open(t)} className="btn btn-secondary btn-sm">Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {editing && <TemplateEditor template={editing.id ? editing : null} onClose={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />}
    </div>
  );
}

function MyTasks() {
  const toast = useToast();
  const [scope, setScope] = useState('open');
  const [items, setItems] = useState(null);
  const load = useCallback(() => api(`/onboarding/items/mine?scope=${scope}`).then(setItems).catch((e) => toast.error(e.message)), [scope]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const setStatus = async (i, status) => {
    try { await api(`/onboarding/items/${i.id}`, { method: 'PATCH', body: { status } }); load(); } catch (e) { toast.error(e.message); }
  };
  return (
    <div className="space-y-4">
      <select value={scope} onChange={(e) => setScope(e.target.value)} className={`${inputCls} w-44`}>
        <option value="open">Open tasks</option><option value="all">All tasks</option>
      </select>
      <ul className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
        {!items && <li className="px-4 py-8 text-center text-sm text-slate-400 loading-cell">Loading…</li>}
        {items?.length === 0 && <li className="px-4 py-8 text-center text-sm text-slate-400">Nothing to do here.</li>}
        {items?.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
            <div>
              <p className={`font-medium ${i.status !== 'PENDING' ? 'text-slate-400 line-through' : ''}`}>{i.title}</p>
              <p className="text-xs text-slate-500">{fullName({ firstName: i.employee.split(' ')[0], lastName: i.employee.split(' ').slice(1).join(' ') })} · {i.employeeCode} · due {fmtDate(i.dueDate)}{i.overdue && <span className="ml-2 font-medium text-red-600">overdue</span>}</p>
            </div>
            {i.status === 'PENDING' ? (
              <button onClick={() => setStatus(i, 'DONE')} className="btn btn-secondary btn-sm text-green-700">Mark done</button>
            ) : <span className="text-xs text-slate-400">{label(i.status)}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function MyOnboarding() {
  const toast = useToast();
  const [plan, setPlan] = useState(undefined);
  const load = useCallback(() => api('/onboarding/plans/mine').then(setPlan).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  if (plan === undefined) return <p className="loading">Loading…</p>;
  if (!plan) return <p className="text-sm text-slate-500">You have no onboarding checklist.</p>;
  return (
    <div className="max-w-3xl space-y-4">
      <p className="text-sm text-slate-500">Your onboarding checklist · {plan.template.name} · <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${PLAN_STYLE[plan.status]}`}>{PLAN_LABEL[plan.status]}</span></p>
      <PlanView plan={plan} onChange={load} />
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
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader icon={ClipboardCheck} title="Onboarding" subtitle="New-hire checklists, reusable templates, and task progress." />
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-ink-200">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'Plans' && <PlansPanel />}
      {tab === 'Templates' && <TemplatesPanel />}
      {tab === 'My onboarding' && <MyOnboarding />}
      {tab === 'My tasks' && <MyTasks />}
    </div>
  );
}
