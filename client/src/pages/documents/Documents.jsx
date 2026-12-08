import { useCallback, useEffect, useState } from 'react';
import { Download, FileText, Lock, Plus, Search, ShieldAlert, Trash2, Building2, Users, UserCircle2 } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import Pager from '../../components/ui/Pager.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';

const CATEGORIES = [['POLICY', 'Policy'], ['CONTRACT', 'Contract'], ['IDENTITY', 'Identity'], ['EDUCATION', 'Education'], ['CERTIFICATE', 'Certificate'], ['OTHER', 'Other']];
const categoryLabel = (c) => CATEGORIES.find(([k]) => k === c)?.[1] ?? c;
const size = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const LIMIT = 15;

// Authenticated download: the file endpoint needs the bearer token, so fetch the bytes and save them.
export async function downloadDocument(doc, toast) {
  try {
    const res = await fetch(`/api/documents/${doc.id}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: doc.fileName }).click();
    URL.revokeObjectURL(url);
  } catch (e) { toast.error(e.message); }
}

// ---------- upload (raw file body; metadata in the query string)
export function UploadModal({ defaultEmployee = null, allowClassified = false, defaultClassified = false, onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [v, setV] = useState({ title: '', category: 'OTHER', expiresOn: '', classified: defaultClassified });
  const [emp, setEmp] = useState(defaultEmployee);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);

  const submit = (e) => {
    e.preventDefault(); setBusy(true); setError(''); setProgress(0);
    const qs = new URLSearchParams({ fileName: file.name, title: v.title.trim(), category: v.category });
    if (emp) qs.set('employeeId', emp.id ?? emp);
    if (v.expiresOn) qs.set('expiresOn', v.expiresOn);
    if (v.classified) qs.set('classified', 'true');
    // XHR gives upload progress, which fetch cannot report.
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/documents?${qs}`);
    xhr.setRequestHeader('Authorization', `Bearer ${tokenStore.get()}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100)); };
    xhr.onload = () => {
      const data = (() => { try { return JSON.parse(xhr.responseText); } catch { return {}; } })();
      if (xhr.status >= 200 && xhr.status < 300) { toast.success(v.classified ? 'Classified document filed' : 'Document uploaded'); onDone(); }
      else { setError(data.details?.map((d) => d.message).join('; ') || data.error || 'Upload failed'); setBusy(false); }
    };
    xhr.onerror = () => { setError('Network problem during upload. Please try again.'); setBusy(false); };
    xhr.send(file);
  };

  return (
    <Modal title="Upload document" onClose={onClose} size="md">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">File</span>
          <input required type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" data-autofocus
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !v.title) setV({ ...v, title: f.name.replace(/\.[^.]+$/, '') }); }}
            className="block w-full rounded-lg border border-dashed border-slate-300 p-3 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-brand-700" />
          <span className="mt-1 block text-xs text-slate-400">PDF, PNG, JPEG or Word · up to 10 MB</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Title</span><input maxLength={150} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Category</span>
            <select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={inputCls}>{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Expires on</span><input type="date" value={v.expiresOn} onChange={(e) => setV({ ...v, expiresOn: e.target.value })} className={inputCls} /></label>
          <div className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Belongs to</span>
            {defaultEmployee ? <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{defaultEmployee.name ?? fullName(defaultEmployee)}</p> : <ManagerPicker value={emp} onChange={setEmp} />}
            {!defaultEmployee && !emp && <span className="mt-1 block text-xs text-slate-400">Leave empty for a company document</span>}</div>
        </div>
        {allowClassified && (
          <label className="flex items-start gap-3 rounded-lg border border-violet-200 bg-violet-50/60 p-3 text-sm">
            <input type="checkbox" checked={v.classified} onChange={(e) => setV({ ...v, classified: e.target.checked })} className="mt-0.5" />
            <span><span className="flex items-center gap-1.5 font-medium text-violet-800"><Lock size={13} /> Classified</span>
              <span className="block text-xs text-violet-700">Only Super Admin can see or delete this. HR and the person it belongs to cannot.</span></span>
          </label>
        )}
        {busy && (
          <div aria-live="polite">
            <div className="mb-1 flex justify-between text-xs text-slate-500"><span>Uploading</span><span className="tabular-nums">{progress}%</span></div>
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-brand-600 transition-[width]" style={{ width: `${progress}%` }} /></div>
          </div>
        )}
        <div className="flex justify-end gap-2 pt-1"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy || !file} className="btn btn-primary">{busy ? 'Uploading…' : 'Upload'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- list
// scope: company | employee | classified | personal.  manage: HR tools (upload, delete, expiry filter).
export function DocumentTable({ scope, employeeId = null, employeeName = '', manage = false, canClassified = false, emptyText = 'No documents here yet.', showEmployeeFilter = false, lockEmployee = null }) {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [expiring, setExpiring] = useState(false);
  const [filterEmp, setFilterEmp] = useState(null);
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => { setPage(1); }, [q, category, expiring, filterEmp, scope]);
  const load = useCallback(() => {
    setLoading(true);
    const p = new URLSearchParams({ scope, page, limit: LIMIT });
    const emp = lockEmployee ?? employeeId ?? filterEmp?.id ?? null;
    if (emp) p.set('employeeId', emp);
    if (q) p.set('q', q);
    if (category) p.set('category', category);
    if (expiring) p.set('expiringSoon', 'true');
    api(`/documents?${p}`).then(setData).catch((e) => toast.error(e.message)).finally(() => setLoading(false));
  }, [scope, page, q, category, expiring, filterEmp, employeeId, lockEmployee]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 220); return () => clearTimeout(t); }, [load]);

  const remove = async () => {
    setBusy(true);
    try { await api(`/documents/${toDelete.id}`, { method: 'DELETE' }); toast.success('Document removed'); setToDelete(null); load(); }
    catch (e) { toast.error(e.message); setToDelete(null); } finally { setBusy(false); }
  };
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));
  const showUpload = manage && scope !== 'personal';

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[13rem] flex-1">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or file name" className={`${inputCls} pl-9`} aria-label="Search documents" />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} w-auto min-w-[9rem]`} aria-label="Category">
          <option value="">All categories</option>{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        {manage && scope !== 'company' && (
          <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} /> Expiring in 30 days</label>
        )}
        {showEmployeeFilter && <div className="min-w-[14rem]"><ManagerPicker value={filterEmp} onChange={setFilterEmp} /></div>}
        {showUpload && <button onClick={() => setUploading(true)} className="btn btn-primary ml-auto"><Plus size={16} /> Upload</button>}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
            <tr>{['Document', 'Category', 'Belongs to', 'Size', 'Expires', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && data.items.length === 0 && <tr><td colSpan={6} className="px-4 py-10 text-center"><span className="loading justify-center">Loading…</span></td></tr>}
            {!loading && data.items.length === 0 && (
              <tr><td colSpan={6} className="px-4 py-12 text-center">
                <FileText size={28} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm text-slate-500">{emptyText}</p>
              </td></tr>
            )}
            {data.items.map((d) => (
              <tr key={d.id} className="border-b border-slate-100 last:border-0 hover:bg-slate-50/60">
                <td className="px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${d.classified ? 'bg-violet-50 text-violet-600' : 'bg-slate-100 text-slate-500'}`}>{d.classified ? <Lock size={15} /> : <FileText size={15} />}</span>
                    <div className="min-w-0"><p className="truncate font-medium text-slate-900">{d.title}</p><p className="truncate text-xs text-slate-400">{d.fileName}</p></div>
                  </div>
                </td>
                <td className="px-4 py-3 text-slate-600">{categoryLabel(d.category)}</td>
                <td className="px-4 py-3">{d.employee ? <span className="text-slate-700">{fullName(d.employee)} <span className="text-xs text-slate-400">{d.employee.employeeCode}</span></span> : <span className="inline-flex items-center gap-1 text-slate-500"><Building2 size={13} /> Company</span>}</td>
                <td className="px-4 py-3 tabular-nums text-slate-500">{size(d.sizeBytes)}</td>
                <td className="px-4 py-3">{d.expiresOn ? <span className={`tabular-nums ${d.expiringSoon ? 'font-medium text-amber-700' : 'text-slate-500'}`}>{fmtDate(d.expiresOn)}{d.expiringSoon && ' · soon'}</span> : <span className="text-slate-300">—</span>}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5">
                    <button onClick={() => downloadDocument(d, toast)} className="btn btn-secondary btn-sm"><Download size={13} /> Download</button>
                    {manage && <button onClick={() => setToDelete(d)} className="icon-btn h-8 w-8 hover:bg-red-50 hover:text-red-600" aria-label={`Remove ${d.title}`}><Trash2 size={15} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data.total > LIMIT && <div className="flex justify-end"><Pager page={page} pages={pages} onChange={setPage} /></div>}

      {uploading && (
        <UploadModal defaultEmployee={employeeId ? { id: employeeId, name: employeeName || 'This person' } : null} allowClassified={canClassified && scope !== 'personal'} defaultClassified={scope === 'classified'}
          onClose={() => setUploading(false)} onDone={() => { setUploading(false); load(); }} />
      )}
      {toDelete && <ConfirmDialog title="Remove document" busy={busy} onConfirm={remove} onCancel={() => setToDelete(null)}
        message={`Remove “${toDelete.title}”? It disappears from every list. The file is kept for retention.`} />}
    </div>
  );
}

// ---------- a person's own documents (used on their profile)
// isSelf: the person viewing their own profile sees "My documents"; HR sees this person's documents and can add to them.
export function PersonDocuments({ employeeId, isSelf, canManage, canClassified = false, employeeName = '' }) {
  if (isSelf) {
    return <DocumentTable scope="personal" emptyText="Nothing filed for you yet." />;
  }
  return (
    <DocumentTable scope="employee" employeeId={employeeId} employeeName={employeeName} manage={canManage} canClassified={canClassified}
      emptyText={`No documents on file for ${employeeName || 'this person'} yet.`} />
  );
}

// ---------- page
export default function Documents() {
  const { can } = useAuth();
  const admin = can('documents.manage');
  const classified = can('documents.classified');
  const tabs = admin
    ? [
        { id: 'company', label: 'Company', icon: Building2, scope: 'company' },
        { id: 'employee', label: 'Employee', icon: Users, scope: 'employee' },
        ...(classified ? [{ id: 'classified', label: 'Classified', icon: ShieldAlert, scope: 'classified' }] : []),
      ]
    : [
        { id: 'company', label: 'Company', icon: Building2, scope: 'company' },
        { id: 'personal', label: 'My documents', icon: UserCircle2, scope: 'personal' },
      ];
  const [tab, setTab] = useState('company');
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  const blurb = {
    company: 'Policies and documents for everyone in the company.',
    employee: 'Documents filed against individual employees. Visible to HR.',
    classified: 'Restricted. Visible to Super Admin only.',
    personal: 'Your own documents, filed by HR. Only you and HR can see them.',
  }[current.id];

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header>
        <h1 className="page-title">Documents</h1>
        <p className="page-subtitle">{blurb}</p>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Document sections">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={current.id === t.id} onClick={() => setTab(t.id)} className={`tab flex items-center gap-2 ${current.id === t.id ? 'tab-active' : ''}`}>
            <t.icon size={15} />{t.label}
          </button>
        ))}
      </nav>
      {current.id === 'classified' && (
        <div className="flex items-start gap-3 rounded-xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900">
          <Lock size={16} className="mt-0.5 shrink-0" /> Classified documents are hidden from HR and from the people they concern. Handle them with care.
        </div>
      )}
      <DocumentTable key={current.id} scope={current.scope} manage={admin && current.id !== 'personal'} canClassified={classified}
        showEmployeeFilter={current.id === 'employee'} emptyText={current.id === 'personal' ? 'Nothing filed for you yet.' : 'No documents here yet.'} />
    </div>
  );
}
