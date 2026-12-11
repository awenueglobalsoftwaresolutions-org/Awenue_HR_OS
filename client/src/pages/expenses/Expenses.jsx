import { useCallback, useEffect, useState } from 'react';
import { Paperclip, Plus, Trash2 } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import { RequestStatusBadge } from '../../components/ui/Badge.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import { todayISO } from '../../lib/dates.js';
import Pager from '../../components/ui/Pager.jsx';
import UnlinkedEmployeeNotice from '../../components/common/UnlinkedEmployeeNotice.jsx';

const STATUS = { DRAFT: 'Draft', SUBMITTED: 'Submitted', APPROVED: 'Approved', REJECTED: 'Rejected', PAID: 'Paid', CANCELLED: 'Cancelled' };
const STATUS_STYLE = { DRAFT: 'bg-slate-100 text-slate-600', SUBMITTED: 'bg-amber-50 text-amber-700', APPROVED: 'bg-green-50 text-green-700', REJECTED: 'bg-red-50 text-red-700', PAID: 'bg-brand-50 text-brand-700', CANCELLED: 'bg-slate-100 text-slate-400' };
const rupees = (minor) => `₹${(minor / 100).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = todayISO;
const LIMIT = 15;

async function openReceipt(id, fileName, toast) {
  try {
    const res = await fetch(`/api/documents/${id}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Could not open the receipt');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: fileName }).click();
    URL.revokeObjectURL(url);
  } catch (e) { toast.error(e.message); }
}

function ClaimModal({ claimId, onClose, onChanged }) {
  const toast = useToast();
  const { user, can } = useAuth();
  const [claim, setClaim] = useState(null);
  const [categories, setCategories] = useState([]);
  const [adding, setAdding] = useState(null); // { categoryId, expenseDate, description, amount }
  const [decision, setDecision] = useState(null); // { approve, note }
  const [payRef, setPayRef] = useState('');
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api(`/expenses/${claimId}`).then(setClaim).catch((e) => toast.error(e.message)), [claimId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); api('/expenses/categories').then(setCategories).catch(() => {}); }, [load]);

  if (!claim) return <Modal title="Expense claim" onClose={onClose} size="xl"><p className="loading">Loading…</p></Modal>;
  const mine = claim.employee.userId === user.id;
  const draft = claim.status === 'DRAFT' && mine;
  const canDecide = claim.status === 'SUBMITTED' && !mine && (can('expenses.manage') || can('expenses.approve'));
  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); toast.success(msg); await load(); onChanged?.(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };

  const addItem = async (e) => {
    e.preventDefault();
    await act(async () => { await api(`/expenses/${claimId}/items`, { method: 'POST', body: { ...adding, amount: Number(adding.amount) } }); setAdding(null); }, 'Expense added');
  };
  const removeItem = (id) => act(() => api(`/expenses/items/${id}`, { method: 'DELETE' }), 'Expense removed');
  const attach = async (item, file) => {
    if (!file) return;
    try {
      const res = await fetch(`/api/expenses/items/${item.id}/receipt?fileName=${encodeURIComponent(file.name)}`, {
        method: 'POST', headers: { Authorization: `Bearer ${tokenStore.get()}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      toast.success('Receipt attached'); await load();
    } catch (e) { toast.error(e.message); }
  };
  const decide = async (e) => {
    e.preventDefault();
    await act(() => api(`/expenses/${claimId}/${decision.approve ? 'approve' : 'reject'}`, { method: 'POST', body: { note: decision.note.trim() || undefined } }).then(() => setDecision(null)), decision.approve ? 'Claim approved' : 'Claim rejected');
  };

  const catName = (id) => categories.find((c) => c.id === id)?.name;
  const chosen = categories.find((c) => c.id === adding?.categoryId);
  const cell = 'px-3 py-2 text-sm';

  return (
    <Modal title={`${claim.claimNo} · ${claim.title}`} onClose={onClose} size="xl">
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-slate-500">{fullName(claim.employee)} · {claim.employee.employeeCode}</span>
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[claim.status]}`}>{STATUS[claim.status]}</span>
        </div>
        {claim.decisionNote && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">Decision note: {claim.decisionNote}</p>}
        {claim.paymentRef && <p className="text-sm text-slate-600">Payment reference: <span className="font-medium">{claim.paymentRef}</span></p>}

        <div className="overflow-x-auto rounded-lg border border-slate-200">
          <table className="w-full text-left">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>{['Date', 'Category', 'Description', 'Amount', 'Receipt', ''].map((h) => <th key={h} className="px-3 py-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {claim.items.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-sm text-slate-400">No expenses yet.</td></tr>}
              {claim.items.map((i) => (
                <tr key={i.id} className="border-b border-slate-100 last:border-0">
                  <td className={cell}>{fmtDate(i.expenseDate)}</td>
                  <td className={cell}>{i.category.name}{!i.category.isActive && <span className="ml-1 text-xs text-red-600">inactive</span>}</td>
                  <td className={cell}>{i.description}</td>
                  <td className={`${cell} tabular-nums`}>{rupees(i.amountMinor)}</td>
                  <td className={cell}>
                    {i.receiptDocumentId ? (
                      <button onClick={() => openReceipt(i.receiptDocumentId, 'receipt', toast)} className="text-brand-700 hover:underline">View</button>
                    ) : i.category.requiresReceipt ? <span className="text-xs text-amber-700">Needed</span> : <span className="text-xs text-slate-400">Optional</span>}
                    {draft && (
                      <label className="ml-2 inline-flex cursor-pointer items-center text-xs text-brand-700 hover:underline">
                        <Paperclip size={12} className="mr-0.5" />{i.receiptDocumentId ? 'Replace' : 'Attach'}
                        <input type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" className="hidden" onChange={(e) => attach(i, e.target.files?.[0])} />
                      </label>
                    )}
                  </td>
                  <td className={cell}>{draft && <button onClick={() => removeItem(i.id)} className="rounded p-1 text-red-500 hover:bg-red-50" aria-label="Remove"><Trash2 size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
            <tfoot><tr className="bg-slate-50 font-medium"><td colSpan={3} className="px-3 py-2 text-right text-sm">Total</td><td className="px-3 py-2 text-sm tabular-nums">{rupees(claim.totalMinor)}</td><td colSpan={2} /></tr></tfoot>
          </table>
        </div>

        {draft && !adding && <button onClick={() => setAdding({ categoryId: '', expenseDate: today(), description: '', amount: '' })} className="flex items-center gap-2 text-sm text-brand-700 hover:underline"><Plus size={14} /> Add expense</button>}
        {adding && (
          <form onSubmit={addItem} className="grid grid-cols-2 gap-3 rounded-lg border border-slate-200 p-3 sm:grid-cols-5">
            <select required value={adding.categoryId} onChange={(e) => setAdding({ ...adding, categoryId: e.target.value })} className={`${inputCls} sm:col-span-2`}>
              <option value="">Category…</option>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            <input required type="date" max={today()} value={adding.expenseDate} onChange={(e) => setAdding({ ...adding, expenseDate: e.target.value })} className={inputCls} />
            <input required type="number" min="0.01" step="0.01" placeholder="Amount (₹)" value={adding.amount} onChange={(e) => setAdding({ ...adding, amount: e.target.value })} className={inputCls} />
            <input required maxLength={250} placeholder="Description" value={adding.description} onChange={(e) => setAdding({ ...adding, description: e.target.value })} className={inputCls} />
            <div className="col-span-2 flex items-center justify-between sm:col-span-5">
              <span className="text-xs text-slate-500">{chosen?.maxAmountMinor ? `Limit ${rupees(chosen.maxAmountMinor)} per item` : ''}{chosen && !chosen.requiresReceipt ? ' · no receipt needed' : ''}</span>
              <div className="flex gap-2">
                <button type="button" onClick={() => setAdding(null)} className="btn btn-secondary">Cancel</button>
                <button disabled={busy} className="btn btn-primary">Add</button>
              </div>
            </div>
          </form>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2">
          {draft && <button disabled={busy || !claim.items.length} onClick={() => act(() => api(`/expenses/${claimId}/submit`, { method: 'POST' }), 'Claim submitted')} className="btn btn-primary">Submit claim</button>}
          {draft && <button onClick={() => setConfirmCancel(true)} className="btn btn-secondary">Cancel claim</button>}
          {claim.status === 'SUBMITTED' && mine && <button onClick={() => setConfirmCancel(true)} className="btn btn-secondary">Withdraw</button>}
          {claim.status === 'REJECTED' && mine && <button disabled={busy} onClick={() => act(() => api(`/expenses/${claimId}/revise`, { method: 'POST' }), 'Claim reopened for editing')} className="btn btn-primary">Revise and resubmit</button>}
          {canDecide && <button onClick={() => setDecision({ approve: false, note: '' })} className="btn btn-outline-danger">Reject</button>}
          {canDecide && <button onClick={() => act(() => api(`/expenses/${claimId}/approve`, { method: 'POST', body: {} }), 'Claim approved')} className="btn btn-success">Approve</button>}
        </div>

        {can('expenses.manage') && claim.status === 'APPROVED' && (
          <div className="flex items-end gap-2 rounded-lg border border-slate-200 p-3">
            <label className="flex-1 text-sm"><span className="mb-1 block text-slate-600">Payment reference (optional)</span><input maxLength={60} value={payRef} onChange={(e) => setPayRef(e.target.value)} className={inputCls} /></label>
            <button disabled={busy} onClick={() => act(() => api(`/expenses/${claimId}/pay`, { method: 'POST', body: { paymentRef: payRef.trim() || null } }), 'Marked as paid')} className="btn btn-primary">Mark paid</button>
          </div>
        )}

        {decision && (
          <form onSubmit={decide} className="space-y-3 rounded-lg border border-red-200 p-3">
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Reason for rejecting *</span>
              <textarea required minLength={3} maxLength={300} rows={2} value={decision.note} onChange={(e) => setDecision({ ...decision, note: e.target.value })} className={inputCls} /></label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setDecision(null)} className="btn btn-secondary">Back</button>
              <button disabled={busy} className="btn btn-danger">Reject claim</button>
            </div>
          </form>
        )}
      </div>
      {confirmCancel && <ConfirmDialog title={claim.status === 'SUBMITTED' ? 'Withdraw claim' : 'Cancel claim'} confirmLabel="Yes" busy={busy}
        message="This cannot be undone. You can start a new claim afterwards." onCancel={() => setConfirmCancel(false)}
        onConfirm={() => act(() => api(`/expenses/${claimId}/cancel`, { method: 'POST' }).then(() => setConfirmCancel(false)), 'Claim cancelled')} />}
    </Modal>
  );
}

function NewClaim({ onClose, onDone }) {
  const toast = useToast();
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true);
    try { const c = await api('/expenses', { method: 'POST', body: { title: title.trim() } }); toast.success(`${c.claimNo} created`); onDone(c.id); }
    catch (err) { toast.error(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="New expense claim" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm"><span className="mb-1 block text-slate-600">What is this claim for? *</span>
          <input required maxLength={150} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Client visit, Pune" className={inputCls} /></label>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">Create</button>
        </div>
      </form>
    </Modal>
  );
}

function ClaimsList({ scope, showEmployee }) {
  const { user } = useAuth();
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const [creating, setCreating] = useState(false);
  const unlinkedMine = scope === 'mine' && !user?.employeeId;
  useEffect(() => { setPage(1); }, [status, q]);
  const load = useCallback(() => {
    if (unlinkedMine) return;
    const p = new URLSearchParams({ scope, page, limit: LIMIT });
    if (status) p.set('status', status);
    if (q) p.set('q', q);
    api(`/expenses?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [scope, page, status, q, unlinkedMine]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);
  if (unlinkedMine) return <UnlinkedEmployeeNotice feature="personal expense claims" />;
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${inputCls} w-44`}>
          <option value="">All statuses</option>{Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search claim, title or employee…" className={`${inputCls} w-72`} />
        {scope === 'mine' && <button onClick={() => setCreating(true)} className="btn btn-primary ml-auto"><Plus size={16} /> New claim</button>}
      </div>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Claim', 'Title', ...(showEmployee ? ['Employee'] : []), 'Total', 'Status', 'Created'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={showEmployee ? 6 : 5} className="px-4 py-8 text-center text-slate-400">No claims here.</td></tr>}
            {data.items.map((c) => (
              <tr key={c.id} onClick={() => setOpen(c.id)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3 font-medium">{c.claimNo}</td>
                <td className="px-4 py-3">{c.title}</td>
                {showEmployee && <td className="px-4 py-3 text-slate-500">{fullName(c.employee)}</td>}
                <td className="px-4 py-3 tabular-nums">{rupees(c.totalMinor)}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[c.status]}`}>{STATUS[c.status]}</span></td>
                <td className="px-4 py-3 text-slate-500">{fmtDate(c.createdAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} claims</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
      {open && <ClaimModal claimId={open} onClose={() => setOpen(null)} onChanged={load} />}
      {creating && <NewClaim onClose={() => setCreating(false)} onDone={(id) => { setCreating(false); load(); setOpen(id); }} />}
    </div>
  );
}

function CategoriesPanel() {
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => api('/expenses/categories?includeInactive=true').then(setItems).catch((e) => toast.error(e.message)), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  const save = async (e) => {
    e.preventDefault(); setBusy(true);
    const body = { name: form.name.trim(), maxAmount: form.maxAmount === '' ? null : Number(form.maxAmount), requiresReceipt: form.requiresReceipt, isActive: form.isActive };
    try { await api(form.id ? `/expenses/categories/${form.id}` : '/expenses/categories', { method: form.id ? 'PATCH' : 'POST', body }); toast.success('Category saved'); setForm(null); load(); }
    catch (err) { setForm((f) => ({ ...f, error: err.details?.map((d) => d.message).join('; ') || err.message })); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-4">
      <div className="flex justify-end"><button onClick={() => setForm({ name: '', maxAmount: '', requiresReceipt: true, isActive: true })} className="btn btn-primary"><Plus size={16} /> New category</button></div>
      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Name', 'Limit per item', 'Receipt', 'Status', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {!items && <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {items?.map((c) => (
              <tr key={c.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3 font-medium">{c.name}</td>
                <td className="px-4 py-3">{c.maxAmountMinor ? rupees(c.maxAmountMinor) : 'No limit'}</td>
                <td className="px-4 py-3">{c.requiresReceipt ? 'Required' : 'Optional'}</td>
                <td className="px-4 py-3">{c.isActive ? <span className="text-green-700">Active</span> : <span className="text-slate-400">Inactive</span>}</td>
                <td className="px-4 py-3 text-right"><button onClick={() => setForm({ id: c.id, name: c.name, maxAmount: c.maxAmountMinor ? c.maxAmountMinor / 100 : '', requiresReceipt: c.requiresReceipt, isActive: c.isActive })} className="btn btn-secondary btn-sm">Edit</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {form && (
        <Modal title={form.id ? 'Edit category' : 'New category'} onClose={() => setForm(null)}>
          <form onSubmit={save} className="space-y-4">
            {form.error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{form.error}</p>}
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Name *</span><input required maxLength={60} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputCls} /></label>
            <label className="block text-sm"><span className="mb-1 block text-slate-600">Limit per item (₹, blank for none)</span><input type="number" min="0.01" step="0.01" value={form.maxAmount} onChange={(e) => setForm({ ...form, maxAmount: e.target.value })} className={inputCls} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.requiresReceipt} onChange={(e) => setForm({ ...form, requiresReceipt: e.target.checked })} /> Receipt required</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.isActive} onChange={(e) => setForm({ ...form, isActive: e.target.checked })} /> Active (available for new claims)</label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setForm(null)} className="btn btn-secondary">Cancel</button>
              <button disabled={busy} className="btn btn-primary">Save</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

export default function Expenses() {
  const { user, can } = useAuth();
  const tabs = [
    can('expenses.self') && { id: 'mine', label: 'My claims' },
    can('expenses.approve') && { id: 'team', label: 'Team approvals' },
    can('expenses.manage') && { id: 'all', label: 'All claims' },
    can('expenses.manage') && { id: 'categories', label: 'Categories' },
  ].filter(Boolean);
  const fallback = !user?.employeeId ? (tabs.find((t) => t.id === 'all' || t.id === 'team')?.id ?? tabs[0]?.id) : tabs[0]?.id;
  const [tab, setTab] = useState(fallback);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  return (
    <div className="space-y-6">
      <h1 className="page-title">Expenses</h1>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setTab(t.id)}
            className={`tab ${current.id === t.id ? 'tab-active' : ''}`}>{t.label}</button>
        ))}
      </div>
      {current.id === 'mine' && <ClaimsList key="mine" scope="mine" />}
      {current.id === 'team' && <ClaimsList key="team" scope="team" showEmployee />}
      {current.id === 'all' && <ClaimsList key="all" scope="all" showEmployee />}
      {current.id === 'categories' && <CategoriesPanel />}
    </div>
  );
}
