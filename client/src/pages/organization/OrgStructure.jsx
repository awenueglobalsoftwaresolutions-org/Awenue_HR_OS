import { useCallback, useEffect, useMemo, useState } from 'react';
import { Building2, ChevronDown, ChevronRight, Pencil, Search, Users, Layers, Maximize2, Minimize2, ArrowRightLeft, Lock } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { Modal } from '../../components/ui/Modal.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import ManagerPicker from '../../components/ManagerPicker.jsx';
import { inputCls } from '../../lib/constants.js';

// ---------- helpers
const flatten = (nodes, out = []) => { nodes.forEach((n) => { out.push(n); flatten(n.children ?? [], out); }); return out; };
const descendantIds = (node) => new Set(flatten(node.children ?? []).map((n) => n.id));
const deepMatch = (node, q) =>
  node.name.toLowerCase().includes(q) || (node.code ?? '').toLowerCase().includes(q) || node.teams.some((t) => t.name.toLowerCase().includes(q)) || node.children.some((c) => deepMatch(c, q));
const allIdsWithChildren = (nodes, out = new Set()) => { nodes.forEach((n) => { if (n.children?.length) { out.add(n.id); allIdsWithChildren(n.children, out); } }); return out; };

function Stat({ icon: Icon, value, label }) {
  return (
    <div className="card flex items-center gap-4 p-4">
      <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600"><Icon size={18} /></span>
      <div><p className="text-2xl font-semibold tabular-nums">{value}</p><p className="text-xs text-slate-500">{label}</p></div>
    </div>
  );
}

// ---------- department tree
function DeptNode({ node, depth, open, onToggle, q, editable, onMove }) {
  const hasChildren = node.children.length > 0;
  const isOpen = open.has(node.id) || !!q;
  const visible = !q || deepMatch(node, q);
  if (!visible) return null;
  return (
    <li role="treeitem" aria-expanded={hasChildren ? isOpen : undefined} aria-level={depth + 1}>
      <div className="group flex items-center gap-2 rounded-lg py-2 pr-2 transition-colors hover:bg-slate-50" style={{ paddingLeft: `${depth * 22 + 6}px` }}>
        {hasChildren ? (
          <button onClick={() => onToggle(node.id)} className="icon-btn h-7 w-7 shrink-0" aria-label={isOpen ? 'Collapse' : 'Expand'}>{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
        ) : <span className="h-7 w-7 shrink-0" />}
        <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${depth === 0 ? 'bg-brand-600 text-white' : 'bg-brand-50 text-brand-600'}`}><Building2 size={15} /></span>
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold text-slate-900">{node.name}{node.code && <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-500">{node.code}</span>}</p>
          {node.teams.length > 0 && (
            <div className="mt-1 flex flex-wrap gap-1">{node.teams.map((t) => <span key={t.id} className="rounded-full border border-slate-200 px-2 py-0.5 text-[11px] text-slate-600">{t.name} · {t.people}</span>)}</div>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1 tabular-nums" title="People directly in this department"><Users size={13} /> {node.people}</span>
          {hasChildren && <span className="hidden items-center gap-1 tabular-nums sm:flex" title="Including sub-departments"><Layers size={13} /> {node.total}</span>}
          {editable && <button onClick={() => onMove(node)} className="btn btn-secondary btn-sm opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"><ArrowRightLeft size={12} /> Move</button>}
        </div>
      </div>
      {hasChildren && isOpen && (
        <ul role="group" className="relative">
          {node.children.map((c) => <DeptNode key={c.id} node={c} depth={depth + 1} open={open} onToggle={onToggle} q={q} editable={editable} onMove={onMove} />)}
        </ul>
      )}
    </li>
  );
}

// ---------- reporting tree
function PersonNode({ node, depth, open, onToggle, q, editable, onChange }) {
  const hasChildren = node.children.length > 0;
  const isOpen = open.has(node.id) || !!q;
  const matches = (n) => n.name.toLowerCase().includes(q) || (n.title ?? '').toLowerCase().includes(q) || n.children.some(matches);
  if (q && !matches(node)) return null;
  return (
    <li role="treeitem" aria-expanded={hasChildren ? isOpen : undefined} aria-level={depth + 1}>
      <div className="group flex items-center gap-2 rounded-lg py-2 pr-2 hover:bg-slate-50" style={{ paddingLeft: `${depth * 22 + 6}px` }}>
        {hasChildren ? (
          <button onClick={() => onToggle(node.id)} className="icon-btn h-7 w-7 shrink-0" aria-label={isOpen ? 'Collapse' : 'Expand'}>{isOpen ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button>
        ) : <span className="h-7 w-7 shrink-0" />}
        <Avatar name={node.name} seed={node.id} employeeId={node.id} size="sm" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900">{node.name}</p>
          <p className="truncate text-xs text-slate-500">{node.title ?? 'No job title'}{node.department && ` · ${node.department}`}</p>
        </div>
        {hasChildren && <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-xs tabular-nums text-slate-600">{node.children.length} report{node.children.length === 1 ? '' : 's'}</span>}
        {editable && <button onClick={() => onChange(node)} className="btn btn-secondary btn-sm opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100 md:focus-visible:opacity-100"><Pencil size={12} /> Manager</button>}
      </div>
      {hasChildren && isOpen && (
        <ul role="group">{node.children.map((c) => <PersonNode key={c.id} node={c} depth={depth + 1} open={open} onToggle={onToggle} q={q} editable={editable} onChange={onChange} />)}</ul>
      )}
    </li>
  );
}

// ---------- dialogs (Super Admin)
function MoveDialog({ node, allDepartments, onClose, onDone }) {
  const toast = useToast();
  const blocked = useMemo(() => new Set([node.id, ...descendantIds(node)]), [node]);
  const options = allDepartments.filter((d) => !blocked.has(d.id));
  const [parentId, setParentId] = useState(node.parentId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api(`/org/tree/departments/${node.id}`, { method: 'PATCH', body: { parentId: parentId || null } }); toast.success(`${node.name} moved`); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Move ${node.name}`} onClose={onClose} size="sm">
      <form onSubmit={save} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="text-sm text-slate-500">Choose where this department sits. Its teams and people move with it.</p>
        <label className="block text-sm"><span className="mb-1.5 block font-medium text-slate-700">Reports into</span>
          <select value={parentId} onChange={(e) => setParentId(e.target.value)} className={inputCls} data-autofocus>
            <option value="">Top level (no parent)</option>
            {options.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <p className="text-xs text-slate-400">Sub-departments of {node.name} are not shown because they would create a loop.</p>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Moving…' : 'Move department'}</button></div>
      </form>
    </Modal>
  );
}

function ManagerDialog({ node, onClose, onDone }) {
  const toast = useToast();
  const [manager, setManager] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    try { await api(`/org/tree/employees/${node.id}/manager`, { method: 'PATCH', body: { managerId: manager?.id ?? null } }); toast.success(`${node.name} now reports to ${manager ? manager.firstName : 'no one'}`); onDone(); }
    catch (err) { setError(err.message); } finally { setBusy(false); }
  };
  return (
    <Modal title={`Reporting line · ${node.name}`} onClose={onClose} size="sm">
      <form onSubmit={save} className="space-y-4">
        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <p className="text-sm text-slate-500">Pick the new manager. Leave it empty to make {node.name} a top-level reporting line.</p>
        <ManagerPicker value={manager} onChange={setManager} excludeId={node.id} />
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button><button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Save reporting line'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- page
export default function OrgStructure() {
  const { can } = useAuth();
  const toast = useToast();
  const restructure = can('org.restructure');
  const [view, setView] = useState('departments');
  const [tree, setTree] = useState(null);
  const [people, setPeople] = useState(null);
  const [open, setOpen] = useState(new Set());
  const [q, setQ] = useState('');
  const [move, setMove] = useState(null);
  const [manager, setManager] = useState(null);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    api('/org/tree').then((t) => { setTree(t); setOpen((o) => (o.size ? o : allIdsWithChildren(t.roots))); }).catch((e) => toast.error(e.message));
    api('/org/reporting-tree').then(setPeople).catch((e) => toast.error(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);

  const allDepts = useMemo(() => (tree ? flatten(tree.roots) : []), [tree]);
  const toggle = (id) => setOpen((o) => { const n = new Set(o); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const needle = q.trim().toLowerCase();
  const expandAll = () => setOpen(new Set(view === 'departments' ? allIdsWithChildren(tree?.roots ?? []) : allIdsWithChildren(people?.roots ?? [])));
  const collapseAll = () => setOpen(new Set());

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Stat icon={Building2} value={tree ? allDepts.length : '—'} label="Departments" />
        <Stat icon={Layers} value={tree ? allDepts.reduce((s, d) => s + d.teams.length, 0) : '—'} label="Teams" />
        <Stat icon={Users} value={people ? people.total : '—'} label="People in the reporting tree" />
      </div>

      <div className="card flex flex-wrap items-center gap-3 p-3">
        <div className="flex rounded-lg bg-slate-100 p-1" role="tablist" aria-label="Structure view">
          {[['departments', 'Departments'], ['reporting', 'Reporting lines']].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={view === k} onClick={() => { setView(k); setQ(''); }}
              className={`rounded-md px-3 py-1.5 text-xs font-medium ${view === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'}`}>{l}</button>
          ))}
        </div>
        <div className="relative min-w-[12rem] flex-1">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={view === 'departments' ? 'Find a department or team' : 'Find a person or job title'} className={`${inputCls} pl-9`} aria-label="Search structure" />
        </div>
        <button onClick={expandAll} className="btn btn-secondary btn-sm"><Maximize2 size={13} /> Expand</button>
        <button onClick={collapseAll} className="btn btn-secondary btn-sm"><Minimize2 size={13} /> Collapse</button>
        {restructure ? (
          <button onClick={() => setEditing((e) => !e)} aria-pressed={editing} className={`btn btn-sm ${editing ? 'btn-primary' : 'btn-secondary'}`}><Pencil size={13} /> {editing ? 'Done editing' : 'Edit structure'}</button>
        ) : (
          <span className="flex items-center gap-1.5 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs text-slate-500" title="Only the Super Admin can change the structure"><Lock size={12} /> View only</span>
        )}
      </div>

      {editing && restructure && (
        <p className="rounded-lg border border-brand-200 bg-brand-50 px-4 py-2.5 text-sm text-brand-800">Editing the structure. Moves and reporting-line changes take effect immediately and are recorded in the audit log.</p>
      )}

      <section className="card p-3 sm:p-4">
        {view === 'departments' ? (
          !tree ? <p className="loading p-4">Loading structure…</p> : tree.roots.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">No departments yet. Add departments under the Departments tab.</div>
          ) : (
            <>
              <ul role="tree" aria-label="Departments" className="space-y-0.5">
                {tree.roots.map((n) => <DeptNode key={n.id} node={n} depth={0} open={open} onToggle={toggle} q={needle} editable={editing && restructure} onMove={setMove} />)}
              </ul>
              {tree.unassigned > 0 && <p className="mt-3 border-t border-slate-100 px-2 pt-3 text-xs text-slate-500">{tree.unassigned} {tree.unassigned === 1 ? 'person is' : 'people are'} not assigned to a department yet.</p>}
            </>
          )
        ) : (
          !people ? <p className="loading p-4">Loading reporting lines…</p> : people.roots.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">No employees yet.</div>
          ) : (
            <>
              <ul role="tree" aria-label="Reporting lines" className="space-y-0.5">
                {people.roots.map((n) => <PersonNode key={n.id} node={n} depth={0} open={open} onToggle={toggle} q={needle} editable={editing && restructure} onChange={setManager} />)}
              </ul>
              {people.truncated && <p className="mt-3 text-xs text-amber-700">Showing the first 2,000 people. Use the People section to find others.</p>}
            </>
          )
        )}
      </section>

      {move && <MoveDialog node={move} allDepartments={allDepts} onClose={() => setMove(null)} onDone={() => { setMove(null); load(); }} />}
      {manager && <ManagerDialog node={manager} onClose={() => setManager(null)} onDone={() => { setManager(null); load(); }} />}
    </div>
  );
}
