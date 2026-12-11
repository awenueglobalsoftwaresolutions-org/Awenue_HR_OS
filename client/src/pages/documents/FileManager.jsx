import { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronRight, Download, FileText, Folder, FolderInput, FolderPlus, Home, Image as ImageIcon, LayoutGrid, List, MoreVertical, Pencil, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useToast } from '../../components/ui/Toast.jsx';
import { ConfirmDialog, Modal } from '../../components/ui/Modal.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { CATEGORIES, fmtDate, inputCls } from '../../lib/constants.js';

const VIEW_KEY = 'awenue_files_view';
const size = (b) => (b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1048576).toFixed(1)} MB`);
const isImage = (m) => m?.startsWith('image/');
const itemsText = (n) => `${n} item${n === 1 ? '' : 's'}`;

export async function downloadFile(doc, toast) {
  try {
    const res = await fetch(`/api/documents/${doc.id}/download`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Download failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: doc.fileName }).click();
    URL.revokeObjectURL(url);
  } catch (e) { toast.error(e.message); }
}

// ---------- upload into the current folder
export function UploadModal({ space, employeeId = null, folderId = null, onClose, onDone }) {
  const toast = useToast();
  const [file, setFile] = useState(null);
  const [v, setV] = useState({ title: '', category: 'OTHER', expiresOn: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const submit = (e) => {
    e.preventDefault(); setBusy(true); setError(''); setProgress(0);
    const qs = new URLSearchParams({ fileName: file.name, title: v.title.trim(), category: v.category });
    if (employeeId && space !== 'COMPANY') qs.set('employeeId', employeeId);
    if (folderId) qs.set('folderId', folderId);
    if (v.expiresOn) qs.set('expiresOn', v.expiresOn);
    if (space === 'CLASSIFIED') qs.set('classified', 'true');
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `/api/documents?${qs}`);
    xhr.setRequestHeader('Authorization', `Bearer ${tokenStore.get()}`);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');
    xhr.upload.onprogress = (ev) => { if (ev.lengthComputable) setProgress(Math.round((ev.loaded / ev.total) * 100)); };
    xhr.onload = () => {
      const data = (() => { try { return JSON.parse(xhr.responseText); } catch { return {}; } })();
      if (xhr.status >= 200 && xhr.status < 300) { toast.success('File uploaded'); onDone(); }
      else { setError(data.details?.map((d) => d.message).join('; ') || data.error || 'Upload failed'); setBusy(false); }
    };
    xhr.onerror = () => { setError('Network problem during upload. Please try again.'); setBusy(false); };
    xhr.send(file);
  };
  return (
    <Modal title="Upload file" onClose={onClose} size="md">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm">
          <span className="mb-1.5 block font-medium text-slate-700">File</span>
          <input required type="file" accept=".pdf,.png,.jpg,.jpeg,.docx" data-autofocus
            onChange={(e) => { const f = e.target.files?.[0] ?? null; setFile(f); if (f && !v.title) setV({ ...v, title: f.name.replace(/\.[^.]+$/, '') }); }}
            className="block w-full rounded-xl border border-dashed border-slate-300 p-3 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-brand-50 file:px-3 file:py-1.5 file:text-brand-700" />
          <span className="mt-1 block text-xs text-slate-400">PDF, PNG, JPEG or Word · up to 10 MB</span>
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Name</span><input maxLength={150} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} className={inputCls} /></label>
          <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Type</span>
            <select value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })} className={inputCls}>{CATEGORIES.map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select></label>
          <label className="block text-sm sm:col-span-2"><span className="mb-1.5 block font-medium text-slate-700">Expires on (optional)</span><input type="date" value={v.expiresOn} onChange={(e) => setV({ ...v, expiresOn: e.target.value })} className={inputCls} /></label>
        </div>
        {space === 'CLASSIFIED' && <p className="rounded-lg border border-brand-200 bg-brand-50 px-3 py-2 text-xs text-brand-800">Classified: only Super Admin can see or remove this file.</p>}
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

// ---------- small dialogs
function NameDialog({ title, label, initial, confirmLabel, onClose, onSubmit }) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(value.trim()); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={title} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">{label}</span>
          <input required maxLength={150} value={value} onChange={(e) => setValue(e.target.value)} className={inputCls} data-autofocus /></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy || !value.trim()} className="btn btn-primary">{busy ? 'Saving…' : confirmLabel}</button></div>
      </form>
    </Modal>
  );
}

function MoveDialog({ item, folders, onClose, onSubmit }) {
  const [target, setTarget] = useState(item.kind === 'folder' ? (item.parentId ?? '') : (item.folderId ?? ''));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // A folder cannot move into itself or its own subfolders.
  const blocked = useMemo(() => {
    if (item.kind !== 'folder') return new Set();
    const kids = new Map();
    folders.forEach((f) => kids.set(f.parentId, [...(kids.get(f.parentId) ?? []), f.id]));
    const out = new Set([item.id]); const stack = [item.id];
    while (stack.length) { for (const c of kids.get(stack.pop()) ?? []) { out.add(c); stack.push(c); } }
    return out;
  }, [item, folders]);
  const submit = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await onSubmit(target || null); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Modal title={`Move “${item.name ?? item.title}”`} onClose={onClose} size="sm">
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Move to</span>
          <select value={target} onChange={(e) => setTarget(e.target.value)} className={inputCls} data-autofocus>
            <option value="">Top level of this place</option>
            {folders.filter((f) => !blocked.has(f.id)).map((f) => <option key={f.id} value={f.id}>{f.path}</option>)}
          </select></label>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Moving…' : 'Move here'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- the item menu (⋮)
function ItemMenu({ actions }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button type="button" onClick={(e) => { e.stopPropagation(); setOpen((o) => !o); }} className="icon-btn h-8 w-8" aria-haspopup="menu" aria-expanded={open} aria-label="More actions">
        <MoreVertical size={15} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-30" onClick={(e) => { e.stopPropagation(); setOpen(false); }} aria-hidden="true" />
          <div role="menu" className="absolute right-0 z-40 mt-1 w-44 overflow-hidden rounded-xl border border-slate-100 bg-white p-1.5 shadow-xl animate-pop-in">
            {actions.filter(Boolean).map((a) => (
              <button key={a.label} role="menuitem" onClick={(e) => { e.stopPropagation(); setOpen(false); a.onClick(); }}
                className={`flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm transition-colors ${a.danger ? 'text-red-600 hover:bg-red-50' : 'text-slate-700 hover:bg-brand-50 hover:text-brand-800'}`}>
                <a.icon size={15} className={a.danger ? '' : 'text-slate-400'} /> {a.label}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function EmptyFolder({ canWrite, onNew, onUpload }) {
  return (
    <div className="flex flex-col items-center px-6 py-14 text-center animate-pop-in">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-500 ring-1 ring-brand-100"><Folder size={26} /></span>
      <p className="font-semibold text-slate-900">This folder is empty</p>
      <p className="mt-1 max-w-sm text-sm text-slate-500">{canWrite ? 'Create a folder to organise files, or upload a file to start.' : 'Nothing has been filed here yet.'}</p>
      {canWrite && (
        <div className="mt-5 flex gap-2">
          <button onClick={onNew} className="btn btn-secondary btn-sm"><FolderPlus size={14} /> New folder</button>
          <button onClick={onUpload} className="btn btn-primary btn-sm"><Upload size={14} /> Upload file</button>
        </div>
      )}
    </div>
  );
}

// ---------- the file manager
// space: COMPANY | EMPLOYEE | CLASSIFIED.  employeeId: the person for EMPLOYEE (or 'me').  canWrite: HR can change things.
export default function FileManager({ space, employeeId = null, canWrite = false, title = 'Files', embedded = false }) {
  const toast = useToast();
  const [view, setView] = useState(() => { try { return localStorage.getItem(VIEW_KEY) || 'list'; } catch { return 'list'; } });
  const [folderId, setFolderId] = useState(null);
  const [data, setData] = useState(null);
  const [folders, setFolders] = useState([]);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState('name');
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { try { localStorage.setItem(VIEW_KEY, view); } catch { /* storage may be blocked */ } }, [view]);
  useEffect(() => { setFolderId(null); setQ(''); }, [space, employeeId]);

  const load = useCallback(() => {
    const p = new URLSearchParams({ space });
    if (employeeId) p.set('employeeId', employeeId);
    if (folderId) p.set('folderId', folderId);
    api(`/documents/browse?${p}`).then(setData).catch((e) => { toast.error(e.message); setData({ folders: [], files: [], breadcrumb: [], folder: null, error: true }); });
  }, [space, employeeId, folderId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); load(); }, [load]);

  // The move dialog needs every folder in this place
  const loadFolders = useCallback(() => {
    const p = new URLSearchParams({ space });
    if (employeeId) p.set('employeeId', employeeId);
    api(`/documents/folders?${p}`).then(setFolders).catch(() => setFolders([]));
  }, [space, employeeId]);
  useEffect(() => { loadFolders(); }, [loadFolders]);

  const refresh = () => { load(); loadFolders(); };
  const hasItems = data && (data.folders.length || data.files.length);
  const needle = q.trim().toLowerCase();
  const folderRows = useMemo(() => (data?.folders ?? []).filter((f) => !needle || f.name.toLowerCase().includes(needle)), [data, needle]);
  const fileRows = useMemo(() => {
    const rows = (data?.files ?? []).filter((d) => !needle || d.title.toLowerCase().includes(needle) || d.fileName.toLowerCase().includes(needle));
    const key = sort === 'modified' ? (a, b) => new Date(b.createdAt) - new Date(a.createdAt) : sort === 'size' ? (a, b) => b.sizeBytes - a.sizeBytes : (a, b) => a.title.localeCompare(b.title);
    return [...rows].sort(key);
  }, [data, needle, sort]);

  const act = async (fn, msg) => {
    setBusy(true);
    try { await fn(); if (msg) toast.success(msg); setDialog(null); refresh(); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const newFolder = (name) => act(() => api('/documents/folders', { method: 'POST', body: { name, space, ...(employeeId && { employeeId }), parentId: folderId } }), 'Folder created');
  const renameFolder = (f, name) => act(() => api(`/documents/folders/${f.id}`, { method: 'PATCH', body: { name } }), 'Folder renamed');
  const renameFile = (d, name) => act(() => api(`/documents/${d.id}`, { method: 'PATCH', body: { title: name } }), 'File renamed');
  const moveFolder = (f, parentId) => act(() => api(`/documents/folders/${f.id}`, { method: 'PATCH', body: { parentId } }), 'Folder moved');
  const moveFile = (d, target) => act(() => api(`/documents/${d.id}`, { method: 'PATCH', body: { folderId: target } }), 'File moved');
  const removeFolder = (f) => act(() => api(`/documents/folders/${f.id}`, { method: 'DELETE' }), 'Folder deleted');
  const removeFile = (d) => act(() => api(`/documents/${d.id}`, { method: 'DELETE' }), 'File deleted');

  const open = (f) => setFolderId(f.id);
  const crumbs = data?.breadcrumb ?? [];
  const folderActions = (f) => [
    { label: 'Open', icon: Folder, onClick: () => open(f) },
    canWrite && { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'rename', kind: 'folder', item: f }) },
    canWrite && { label: 'Move', icon: FolderInput, onClick: () => setDialog({ type: 'move', kind: 'folder', item: f }) },
    canWrite && { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDialog({ type: 'delete', kind: 'folder', item: f }) },
  ];
  const fileActions = (d) => [
    { label: 'Download', icon: Download, onClick: () => downloadFile(d, toast) },
    canWrite && { label: 'Rename', icon: Pencil, onClick: () => setDialog({ type: 'rename', kind: 'file', item: d }) },
    canWrite && { label: 'Move', icon: FolderInput, onClick: () => setDialog({ type: 'move', kind: 'file', item: d }) },
    canWrite && { label: 'Delete', icon: Trash2, danger: true, onClick: () => setDialog({ type: 'delete', kind: 'file', item: d }) },
  ];

  return (
    <div className="space-y-4">
      {!embedded && (
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div><h1 className="page-title">{title}</h1></div>
        </header>
      )}

      {/* Toolbar: where you are, search, sort, view, actions */}
      <div className="card flex flex-wrap items-center gap-2 p-3">
        <nav className="flex min-w-0 flex-1 items-center gap-1 text-sm" aria-label="Folder path">
          <button onClick={() => setFolderId(null)} className={`flex items-center gap-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-slate-100 ${!folderId ? 'font-semibold text-slate-900' : 'text-slate-500'}`}><Home size={14} /> Root</button>
          {crumbs.map((c, i) => (
            <span key={c.id} className="flex min-w-0 items-center gap-1">
              <ChevronRight size={14} className="shrink-0 text-slate-300" />
              <button onClick={() => setFolderId(c.id)} className={`truncate rounded-lg px-2 py-1 transition-colors hover:bg-slate-100 ${i === crumbs.length - 1 ? 'font-semibold text-slate-900' : 'text-slate-500'}`}>{c.name}</button>
            </span>
          ))}
        </nav>
        <div className="relative min-w-[11rem]">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter this folder" className={`${inputCls} !py-1.5 pl-9`} aria-label="Filter files" />
        </div>
        <select value={sort} onChange={(e) => setSort(e.target.value)} className={`${inputCls} !w-auto !py-1.5`} aria-label="Sort by">
          <option value="name">Name</option><option value="modified">Newest first</option><option value="size">Largest first</option>
        </select>
        <div className="flex rounded-lg border border-slate-200 p-0.5" role="group" aria-label="View">
          <button onClick={() => setView('list')} aria-pressed={view === 'list'} className={`rounded-md p-1.5 ${view === 'list' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-700'}`} aria-label="List view"><List size={15} /></button>
          <button onClick={() => setView('grid')} aria-pressed={view === 'grid'} className={`rounded-md p-1.5 ${view === 'grid' ? 'bg-slate-100 text-slate-900' : 'text-slate-400 hover:text-slate-700'}`} aria-label="Grid view"><LayoutGrid size={15} /></button>
        </div>
        <button onClick={refresh} className="icon-btn h-9 w-9" aria-label="Refresh"><RefreshCw size={15} /></button>
        {canWrite && <button onClick={() => setDialog({ type: 'newFolder' })} className="btn btn-secondary btn-sm"><FolderPlus size={14} /> New folder</button>}
        {canWrite && <button onClick={() => setDialog({ type: 'upload' })} className="btn btn-primary btn-sm"><Upload size={14} /> Upload</button>}
      </div>

      {!data ? (
        <div className="card h-64 animate-pulse bg-slate-50" aria-busy="true" />
      ) : data.error ? (
        <div className="card px-6 py-12 text-center text-sm text-slate-500">This place could not be opened. Check your access, or go back to the root.</div>
      ) : !hasItems ? (
        <div className="card"><EmptyFolder canWrite={canWrite} onNew={() => setDialog({ type: 'newFolder' })} onUpload={() => setDialog({ type: 'upload' })} /></div>
      ) : view === 'list' ? (
        <div className="table-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-100 bg-slate-50/90 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
              <tr>{['Name', 'Type', 'Size', 'Modified', ''].map((h) => <th key={h} className="px-4 py-2.5 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {folderRows.map((f) => (
                <tr key={`f-${f.id}`} onDoubleClick={() => open(f)} className="group">
                  <td className="px-4 py-2.5"><button onClick={() => open(f)} className="flex items-center gap-3 text-left"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-brand-50 text-brand-600"><Folder size={16} /></span><span className="font-medium text-slate-900 hover:text-brand-700">{f.name}</span></button></td>
                  <td className="px-4 py-2.5 text-slate-500">Folder</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{itemsText(f.childCount + f.fileCount)}</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{fmtDate(f.updatedAt)}</td>
                  <td className="px-4 py-2.5"><div className="flex justify-end"><ItemMenu actions={folderActions(f)} /></div></td>
                </tr>
              ))}
              {fileRows.map((d) => (
                <tr key={`d-${d.id}`} className="group">
                  <td className="px-4 py-2.5">
                    <button onClick={() => downloadFile(d, toast)} className="flex min-w-0 items-center gap-3 text-left">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">{isImage(d.mimeType) ? <ImageIcon size={16} /> : <FileText size={16} />}</span>
                      <span className="min-w-0"><span className="block truncate font-medium text-slate-900 hover:text-brand-700">{d.title}</span><span className="block truncate text-xs text-slate-400">{d.fileName}</span></span>
                    </button>
                  </td>
                  <td className="px-4 py-2.5 text-slate-500">{d.mimeType === 'application/pdf' ? 'PDF' : d.mimeType.includes('wordprocessing') ? 'Word' : d.mimeType.startsWith('image/') ? 'Image' : 'File'}</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{size(d.sizeBytes)}</td>
                  <td className="px-4 py-2.5 tabular-nums text-slate-500">{fmtDate(d.createdAt)}</td>
                  <td className="px-4 py-2.5"><div className="flex justify-end"><ItemMenu actions={fileActions(d)} /></div></td>
                </tr>
              ))}
              {folderRows.length === 0 && fileRows.length === 0 && <tr><td colSpan={5} className="px-4 py-10 text-center text-sm text-slate-400">Nothing matches “{q}”.</td></tr>}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {folderRows.map((f) => (
            <div key={`f-${f.id}`} className="group relative">
              <button onClick={() => open(f)} onDoubleClick={() => open(f)} className="card flex w-full flex-col items-start gap-3 p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Folder size={20} /></span>
                <span className="w-full truncate text-sm font-semibold text-slate-900">{f.name}</span>
                <span className="text-xs text-slate-400">{itemsText(f.childCount + f.fileCount)}</span>
              </button>
              <div className="absolute right-2 top-2 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100"><ItemMenu actions={folderActions(f)} /></div>
            </div>
          ))}
          {fileRows.map((d) => (
            <div key={`d-${d.id}`} className="group relative">
              <button onClick={() => downloadFile(d, toast)} className="card flex w-full flex-col items-start gap-3 p-4 text-left transition-all hover:-translate-y-0.5 hover:shadow-md">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500">{isImage(d.mimeType) ? <ImageIcon size={20} /> : <FileText size={20} />}</span>
                <span className="w-full truncate text-sm font-semibold text-slate-900">{d.title}</span>
                <span className="text-xs text-slate-400">{size(d.sizeBytes)} · {fmtDate(d.createdAt)}</span>
              </button>
              <div className="absolute right-2 top-2 opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100"><ItemMenu actions={fileActions(d)} /></div>
            </div>
          ))}
          {folderRows.length === 0 && fileRows.length === 0 && <p className="col-span-full py-10 text-center text-sm text-slate-400">Nothing matches “{q}”.</p>}
        </div>
      )}

      {dialog?.type === 'newFolder' && <NameDialog title="New folder" label="Folder name" initial="" confirmLabel="Create folder" onClose={() => setDialog(null)} onSubmit={newFolder} />}
      {dialog?.type === 'rename' && (
        <NameDialog title={dialog.kind === 'folder' ? 'Rename folder' : 'Rename file'} label="Name" initial={dialog.kind === 'folder' ? dialog.item.name : dialog.item.title} confirmLabel="Save name"
          onClose={() => setDialog(null)} onSubmit={(name) => (dialog.kind === 'folder' ? renameFolder(dialog.item, name) : renameFile(dialog.item, name))} />
      )}
      {dialog?.type === 'move' && <MoveDialog item={{ ...dialog.item, kind: dialog.kind }} folders={folders} onClose={() => setDialog(null)} onSubmit={(target) => (dialog.kind === 'folder' ? moveFolder(dialog.item, target) : moveFile(dialog.item, target))} />}
      {dialog?.type === 'delete' && (
        <ConfirmDialog title={dialog.kind === 'folder' ? 'Delete folder' : 'Delete file'} busy={busy} confirmLabel="Delete" onCancel={() => setDialog(null)}
          onConfirm={() => (dialog.kind === 'folder' ? removeFolder(dialog.item) : removeFile(dialog.item))}
          message={dialog.kind === 'folder' ? `Delete “${dialog.item.name}”? Only empty folders can be deleted. Move or delete what is inside first.` : `Delete “${dialog.item.title}”? It leaves every list. The file is kept for the record.`} />
      )}
      {dialog?.type === 'upload' && <UploadModal space={space} employeeId={employeeId} folderId={folderId} onClose={() => setDialog(null)} onDone={() => { setDialog(null); refresh(); }} />}
    </div>
  );
}
