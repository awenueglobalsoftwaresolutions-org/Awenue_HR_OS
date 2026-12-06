import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search, Users } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { CATEGORIES, categoryLabel, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import EmptyState from '../../components/common/EmptyState.jsx';

const LIMIT = 15;

export default function EmployeeList() {
  const { can } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [data, setData] = useState({ items: [], total: 0 });
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [filters, setFilters] = useState({ q: '', departmentId: '', category: '', status: '' });
  const [departments, setDepartments] = useState([]);

  useEffect(() => { api('/org/departments?limit=200').then((d) => setDepartments(d.items)).catch(() => {}); }, []);
  useEffect(() => { setPage(1); }, [filters]);
  useEffect(() => {
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams({ page, limit: LIMIT });
        Object.entries(filters).forEach(([k, v]) => v && params.set(k, v));
        setData(await api(`/employees?${params}`));
      } catch (e) { toast.error(e.message); } finally { setLoading(false); }
    }, 250);
    return () => clearTimeout(t);
  }, [page, filters]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));
  const pages = Math.max(1, Math.ceil(data.total / LIMIT));
  const hasFilters = Object.values(filters).some(Boolean);

  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader
        icon={Users}
        title="Employees"
        subtitle="Manage people records, departments, reporting lines, and active status."
        actions={
          can('employees.create') && (
            <Link to="/employees/new" className="btn btn-primary">
              <Plus className="h-4 w-4" /> Add employee
            </Link>
          )
        }
      />

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <div className="relative">
          <Search className="absolute left-3.5 top-2.5 h-4 w-4 text-ink-400" />
          <input value={filters.q} onChange={set('q')} placeholder="Search name, ID or email…" className={`${inputCls} w-72 !rounded-full !bg-ink-50 !py-1.5 !pl-10`} />
        </div>
        <select value={filters.departmentId} onChange={set('departmentId')} className={`${inputCls} w-48 !py-1.5`}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={filters.category} onChange={set('category')} className={`${inputCls} w-40 !py-1.5`}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select value={filters.status} onChange={set('status')} className={`${inputCls} w-36 !py-1.5`}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
        {hasFilters && (
          <button type="button" onClick={() => setFilters({ q: '', departmentId: '', category: '', status: '' })} className="text-xs font-medium text-brand-600 hover:text-brand-800">
            Clear filters
          </button>
        )}
      </div>

      <div className="table-card">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr>{['ID', 'Name', 'Department', 'Designation', 'Manager', 'Category', 'Status'].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className={loading && data.items.length ? 'opacity-60' : ''}>
              {loading && !data.items.length && <tr><td colSpan={7} className="px-4 py-8 text-center text-ink-400 loading-cell">Loading…</td></tr>}
              {!loading && data.items.length === 0 && (
                <tr>
                  <td colSpan={7}>
                    <EmptyState
                      icon={Users}
                      title="No employees found"
                      description={hasFilters ? 'Try clearing or adjusting your active filters.' : 'Add your first employee record to start building your directory.'}
                      action={can('employees.create') && !hasFilters ? <Link to="/employees/new" className="btn btn-primary btn-sm"><Plus className="h-4 w-4" /> Add employee</Link> : null}
                    />
                  </td>
                </tr>
              )}
              {data.items.map((e) => (
                <tr key={e.id} onClick={() => navigate(`/employees/${e.id}`)} className="cursor-pointer">
                  <td className="px-3 py-2.5 font-medium tabular-nums text-ink-500">{e.employeeCode}</td>
                  <td className="px-3 py-2.5">
                    <p className="font-semibold text-ink-900">{fullName(e)}</p>
                    <p className="text-xs text-ink-500">{e.workEmail}</p>
                  </td>
                  <td className="px-3 py-2.5 text-ink-700">{e.department?.name ?? '—'}</td>
                  <td className="px-3 py-2.5 text-ink-700">{e.designation?.title ?? '—'}</td>
                  <td className="px-3 py-2.5 text-ink-700">{e.manager ? fullName(e.manager) : '—'}</td>
                  <td className="px-3 py-2.5 text-ink-700">{categoryLabel(e.category)}</td>
                  <td className="px-3 py-2.5"><StatusBadge active={e.isActive} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="flex items-center justify-between text-xs text-ink-500">
        <span className="tabular-nums">{data.total} total</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
    </div>
  );
}
