import { useCallback, useEffect, useState } from 'react';
import { Download, FolderOpen, Plus, Search, Trash2 } from 'lucide-react';
import PageHeader from '../../components/common/PageHeader.jsx';
import { api, tokenStore } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { fmtDate, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

const CATEGORIES = [['POLICY', 'Policy'], ['CONTRACT', 'Contract'], ['IDENTITY', 'Identity'], ['EDUCATION', 'Education'], ['CERTIFICATE', 'Certificate'], ['OTHER', 'Other']];
const label = (c) => CATEGORIES.find(([k]) => k === c)?.[1] ?? c;
const size = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const LIMIT = 15;

// Authenticated download: the file endpoint needs the bearer token, so fetch it and save the blob.
async function download(doc, toast) {
  try {
    const res = await fetch(`/api/documents/${doc.id}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: doc.fileName }).click();
    URL.revokeObjectURL(url);
  } catch (e) { toast.error(e.message); }
}

function UploadModal({ onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [v, setV] = useState({ title: '', category: 'OTHER', expiresOn: '' });
  const [emp, setEmp] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const qs = new URLSearchParams({ fileName: file.name, title: v.title.trim(), category: v.category });
    if (emp) qs.set('employeeId', emp.id);
    if (v.expiresOn) qs.set('expiresOn', v.expiresOn);
    try {
      const res = await fetch(`/api/documents?${qs}`, { method: 'POST', headers: { Authorization: `Bearer ${tokenStore.get()}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.details?.map((d) => d.message).join('; ') || data.error || 'Upload failed');
      toast.success('Document uploaded'); onDone();
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title="Upload document" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1 block text-slate-600">File * (PDF, PNG, JPEG or Word, up to 10 MB)</span>
          <input required type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !v.title) setV({ ...v, title: f.name.replace(/\.[^.]+$/, '') }); }} className="block w-full text-sm" />
        </label>
        <label className="block text-sm"><span className="mb-1 block text-slate-600">Title</span><input maxLength={150} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Category</span>
            <select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={inputCls}>{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="block text-sm"><span className="mb-1 block text-slate-600">Expires on</span><input type="date" value={v.expiresOn} onChange={(e) => setV({ ...v, expiresOn: e.target.value })} className={inputCls} /></label>
        </div>
        <div><span className="mb-1 block text-sm text-slate-600">About (leave empty for a company document)</span><ManagerPicker value={emp} onChange={setEmp} /></div>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy || !file} className="btn btn-primary">{busy ? 'Uploading…' : 'Upload'}</button>
        </div>
      </form>
    </Modal>
  );
}

function DocumentList({ scope, manage }) {
  const toast = useToast();
  const [data, setData] = useState({ items: [], total: 0 });
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');
  const [expiring, setExpiring] = useState(false);
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [toDelete, setToDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { setPage(1); }, [q, category, expiring, scope]);
  const load = useCallback(() => {
    const p = new URLSearchParams({ scope, page, limit: LIMIT });
    if (q) p.set('q', q);
    if (category) p.set('category', category);
    if (expiring) p.set('expiringSoon', 'true');
    api(`/documents?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [scope, page, q, category, expiring]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const remove = async () => {
    setBusy(true);
    try { await api(`/documents/${toDelete.id}`, { method: 'DELETE' }); toast.success('Document deleted'); setToDelete(null); load(); }
    catch (e) { toast.error(e.message); setToDelete(null); } finally { setBusy(false); }
  };
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative"><Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search title or file…" className={`${inputCls} w-64 pl-9`} /></div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputCls} w-44`}>
          <option value="">All categories</option>{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
        </select>
        {manage && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={expiring} onChange={(e) => setExpiring(e.target.checked)} /> Expiring in 30 days</label>}
        {manage && <button onClick={() => setUploading(true)} className="btn btn-primary ml-auto"><Plus size={16} /> Upload</button>}
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['Title', 'Category', 'For', 'Size', 'Expires', ''].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {data.items.length === 0 && <tr><td colSpan={6} className="px-4 py-8 text-center text-slate-400">No documents here.</td></tr>}
            {data.items.map((d) => (
              <tr key={d.id} className="border-b border-slate-100 last:border-0">
                <td className="px-4 py-3"><p className="font-medium">{d.title}</p><p className="text-xs text-slate-400">{d.fileName}</p></td>
                <td className="px-4 py-3 text-slate-600">{label(d.category)}</td>
                <td className="px-4 py-3">{d.employee ? <span>{fullName(d.employee)} <span className="text-xs text-slate-400">{d.employee.employeeCode}</span></span> : <span className="text-slate-500">Company</span>}</td>
                <td className="px-4 py-3 text-slate-500">{size(d.sizeBytes)}</td>
                <td className={`px-4 py-3 ${d.expiringSoon ? 'font-medium text-amber-700' : 'text-slate-500'}`}>{d.expiresOn ? fmtDate(d.expiresOn) : '—'}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1">
                    <button onClick={() => download(d, toast)} className="btn btn-secondary btn-sm"><Download size={13} className="mr-1 inline" />Download</button>
                    {manage && <button onClick={() => setToDelete(d)} className="rounded p-1.5 text-red-500 hover:bg-red-50" aria-label="Delete"><Trash2 size={15} /></button>}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} documents</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>

      {uploading && <UploadModal onClose={() => setUploading(false)} onDone={() => { setUploading(false); load(); }} />}
      {toDelete && <ConfirmDialog title="Delete document" busy={busy} onConfirm={remove} onCancel={() => setToDelete(null)}
        message={`Delete "${toDelete.title}"? It will be hidden from everyone. The file is kept for retention.`} />}
    </div>
  );
}

export default function Documents() {
  const { can } = useAuth();
  const manage = can('documents.manage');
  const tabs = [
    { id: 'company', label: 'Company library', scope: 'company' },
    { id: 'personal', label: 'My documents', scope: 'personal' },
    ...(manage ? [{ id: 'all', label: 'All documents', scope: 'all' }] : []),
  ];
  const [tab, setTab] = useState('company');
  const current = tabs.find((t) => t.id === tab) ?? tabs[0];
  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader icon={FolderOpen} title="Documents" subtitle="Company policies, personal employee documents, and expiry tracking." />
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-ink-200">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={current.id === t.id} onClick={() => setTab(t.id)}
            className={`tab ${current.id === t.id ? 'tab-active' : ''}`}>{t.label}</button>
        ))}
      </div>
      <DocumentList key={current.id} scope={current.scope} manage={manage && current.id === 'all'} />
    </div>
  );
}
