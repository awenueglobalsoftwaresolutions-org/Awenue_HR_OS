import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, LayoutGrid, List, Plus, Search, Sun, X } from 'lucide-react';
import { api, tokenStore } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import Avatar from '../../components/ui/Avatar.jsx';
import Pager from '../../components/ui/Pager.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { CATEGORIES, categoryLabel, fmtDate, fullName } from '../../lib/constants.js';

const LIMIT = 24;
const STATUS_TABS = [['', 'Everyone'], ['active', 'Active'], ['inactive', 'Inactive']];

async function downloadCsv(params, toast) {
  try {
    const res = await fetch(`/api/employees/export.csv?${params}`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Export failed');
    const url = URL.createObjectURL(await res.blob());
    Object.assign(document.createElement('a'), { href: url, download: `employees-${new Date().toISOString().slice(0, 10)}.csv` }).click();
    URL.revokeObjectURL(url);
    toast.success('Directory exported');
  } catch (e) { toast.error(e.message); }
}

function Person({ e, grid }) {
  const off = e.onLeaveToday;
  const title = e.designation?.title ?? 'No job title';
  return (
    <Link to={`/employees/${e.id}`} className={`group block rounded-xl border bg-white transition-all hover:-translate-y-0.5 hover:shadow-md ${off ? 'border-slate-200 opacity-60' : 'border-slate-200 hover:border-brand-200'} ${grid ? 'p-5' : ''}`}>
      {grid ? (
        <div className="flex flex-col items-center text-center">
          <Avatar name={fullName(e)} seed={e.id} employeeId={e.id} size="lg" />
          <p className="mt-3 w-full truncate font-semibold text-slate-900 group-hover:text-brand-700">{fullName(e)}</p>
          <p className="w-full truncate text-xs text-slate-500">{title}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-1.5">
            {e.department && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-600">{e.department.name}</span>}
            {!e.isActive && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[11px] text-slate-600">Inactive</span>}
            {off && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700"><Sun size={10} /> On leave</span>}
          </div>
          <p className="mt-3 text-[11px] text-slate-400">{e.employeeCode}</p>
        </div>
      ) : null}
    </Link>
  );
}

export default function EmployeeList() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [page, setPage] = useState(1);
  const [view, setView] = useState(() => (typeof localStorage !== 'undefined' && localStorage.getItem('awenue_emp_view')) || 'table');
  const [f, setF] = useState({ q: '', departmentId: '', category: '', status: '' });
  const [departments, setDepartments] = useState([]);

  useEffect(() => { api('/org/departments?limit=200').then((d) => setDepartments(d.items)).catch(() => {}); }, []);
  useEffect(() => { setPage(1); }, [f]);
  useEffect(() => { try { localStorage.setItem('awenue_emp_view', view); } catch { /* storage may be blocked */ } }, [view]);

  const load = useCallback(() => {
    const p = new URLSearchParams({ page, limit: LIMIT });
    Object.entries(f).forEach(([k, v]) => v && p.set(k, v));
    api(`/employees?${p}`).then(setData).catch((e) => toast.error(e.message));
  }, [page, f]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setData(null); const t = setTimeout(load, 220); return () => clearTimeout(t); }, [load]);

  const set = (k) => (ev) => setF((x) => ({ ...x, [k]: ev.target.value }));
  const hasFilters = Object.values(f).some(Boolean);
  const exportParams = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString();

  return (
    <div className="w-full space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="page-title">People</h1>
          <p className="page-subtitle">{data ? `${data.total} ${data.total === 1 ? 'person' : 'people'}${hasFilters ? ' match your filters' : ' in the directory'}` : 'Loading directory…'}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {can('employees.read') && <button onClick={() => downloadCsv(exportParams, toast)} className="btn btn-secondary"><Download size={16} /> Export CSV</button>}
          {can('employees.create') && <Link to="/employees/new" className="btn btn-primary"><Plus size={16} /> Add employee</Link>}
        </div>
      </header>

      <div className="card flex flex-wrap items-center gap-2.5 p-2.5 lg:flex-nowrap">
        <div className="relative min-w-[14rem] flex-1">
          <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={f.q}
            onChange={set('q')}
            placeholder="Search by name, ID or email…"
            className="h-9 w-full rounded-xl border border-slate-200/90 bg-slate-50/80 pl-9 pr-8 text-sm text-slate-900 placeholder:text-slate-400 transition-all focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15"
            aria-label="Search people"
          />
          {f.q && (
            <button
              type="button"
              onClick={() => setF((x) => ({ ...x, q: '' }))}
              className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              aria-label="Clear search"
            >
              <X size={13} />
            </button>
          )}
        </div>

        <select
          value={f.departmentId}
          onChange={set('departmentId')}
          className="h-9 shrink-0 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 text-sm text-slate-700 transition-all hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15"
          aria-label="Department"
        >
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>

        <select
          value={f.category}
          onChange={set('category')}
          className="h-9 shrink-0 rounded-xl border border-slate-200/90 bg-slate-50/80 px-3 text-sm text-slate-700 transition-all hover:border-slate-300 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-brand-500/15"
          aria-label="Employment type"
        >
          <option value="">All types</option>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>

        <div className="inline-flex h-9 shrink-0 items-center rounded-xl bg-slate-100/90 p-1" role="tablist" aria-label="Status">
          {STATUS_TABS.map(([v, label]) => (
            <button
              key={v}
              type="button"
              role="tab"
              aria-selected={f.status === v}
              onClick={() => setF((x) => ({ ...x, status: v }))}
              className={`h-7 rounded-lg px-3 text-xs font-medium transition-all ${f.status === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'}`}
            >
              {label}
            </button>
          ))}
        </div>

        {hasFilters && (
          <button
            type="button"
            onClick={() => setF({ q: '', departmentId: '', category: '', status: '' })}
            className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl px-2.5 text-xs font-medium text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800"
            title="Reset all filters"
          >
            <X size={13} /> Clear
          </button>
        )}

        <div className="inline-flex h-9 shrink-0 items-center rounded-xl border border-slate-200/90 bg-slate-50/80 p-1" role="group" aria-label="View">
          <button
            type="button"
            onClick={() => setView('table')}
            aria-pressed={view === 'table'}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-all ${view === 'table' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-slate-700'}`}
            aria-label="Table view"
            title="Table view"
          >
            <List size={15} />
          </button>
          <button
            type="button"
            onClick={() => setView('cards')}
            aria-pressed={view === 'cards'}
            className={`flex h-7 w-7 items-center justify-center rounded-lg transition-all ${view === 'cards' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-400 hover:text-slate-700'}`}
            aria-label="Card view"
            title="Card view"
          >
            <LayoutGrid size={15} />
          </button>
        </div>
      </div>

      {!data && <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">{[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className="h-28 animate-pulse rounded-xl bg-slate-200/60" />)}</div>}

      {data && data.items.length === 0 && (
        <div className="card flex flex-col items-center px-6 py-14 text-center">
          <p className="font-medium text-slate-700">No one matches these filters</p>
          <p className="mt-1 text-sm text-slate-500">Try a different search, or clear the filters.</p>
          {hasFilters && <button onClick={() => setF({ q: '', departmentId: '', category: '', status: '' })} className="btn btn-secondary mt-5">Clear filters</button>}
        </div>
      )}

      {data && data.items.length > 0 && view === 'cards' && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5">
          {data.items.map((e) => <Person key={e.id} e={e} grid />)}
        </div>
      )}

      {data && data.items.length > 0 && view === 'table' && (
        <div className="table-card">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50/80 text-xs uppercase tracking-wide text-slate-500">
              <tr>{['Person', 'Job title', 'Department', 'Reports to', 'Type', 'Joined', 'Status'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {data.items.map((e) => (
                <tr key={e.id} onClick={() => navigate(`/employees/${e.id}`)} className={`cursor-pointer border-b border-slate-100 last:border-0 ${e.onLeaveToday ? 'text-slate-400' : ''}`}>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar name={fullName(e)} seed={e.id} employeeId={e.id} size="sm" className={e.onLeaveToday ? 'opacity-60' : ''} />
                      <div className="min-w-0">
                        <p className={`truncate font-medium ${e.onLeaveToday ? 'text-slate-500' : 'text-slate-900'}`}>{fullName(e)}</p>
                        <p className="truncate text-xs text-slate-400">{e.employeeCode} · {e.workEmail}</p>
                      </div>
                      {e.onLeaveToday && <span className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] text-amber-700"><Sun size={10} /> On leave</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">{e.designation?.title ?? <span className="text-slate-300">—</span>}</td>
                  <td className="px-4 py-3">{e.department?.name ?? <span className="text-slate-300">—</span>}</td>
                  <td className="px-4 py-3">{e.manager ? fullName(e.manager) : <span className="text-slate-300">—</span>}</td>
                  <td className="px-4 py-3 text-slate-600">{categoryLabel(e.category)}</td>
                  <td className="px-4 py-3 tabular-nums text-slate-500">{fmtDate(e.joiningDate)}</td>
                  <td className="px-4 py-3"><StatusBadge active={e.isActive} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {data && data.total > LIMIT && (
        <div className="flex justify-end"><Pager page={page} pages={Math.max(1, Math.ceil(data.total / LIMIT))} onChange={setPage} /></div>
      )}
    </div>
  );
}
