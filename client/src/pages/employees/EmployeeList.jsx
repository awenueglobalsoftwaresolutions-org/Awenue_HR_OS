import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../../components/ui/Toast.jsx';
import { StatusBadge } from '../../components/ui/Badge.jsx';
import { CATEGORIES, categoryLabel, fullName, inputCls } from '../../lib/constants.js';
import Pager from '../../components/ui/Pager.jsx';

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

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="page-title">Employees</h1>
        {can('employees.create') && (
          <Link to="/employees/new" className="btn btn-primary">
            <Plus size={16} /> Add employee
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
          <input value={filters.q} onChange={set('q')} placeholder="Search name, ID or email…" className={`${inputCls} w-72 pl-9`} />
        </div>
        <select value={filters.departmentId} onChange={set('departmentId')} className={`${inputCls} w-48`}>
          <option value="">All departments</option>
          {departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={filters.category} onChange={set('category')} className={`${inputCls} w-40`}>
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select value={filters.status} onChange={set('status')} className={`${inputCls} w-36`}>
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="inactive">Inactive</option>
        </select>
      </div>

      <div className="table-card">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
            <tr>{['ID', 'Name', 'Department', 'Designation', 'Manager', 'Category', 'Status'].map((h) => <th key={h} className="px-4 py-3 font-medium">{h}</th>)}</tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400 loading-cell">Loading…</td></tr>}
            {!loading && data.items.length === 0 && <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-400">No employees found.</td></tr>}
            {!loading && data.items.map((e) => (
              <tr key={e.id} onClick={() => navigate(`/employees/${e.id}`)} className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="px-4 py-3 text-slate-500">{e.employeeCode}</td>
                <td className="px-4 py-3">
                  <p className="font-medium">{fullName(e)}</p>
                  <p className="text-xs text-slate-400">{e.workEmail}</p>
                </td>
                <td className="px-4 py-3">{e.department?.name ?? '—'}</td>
                <td className="px-4 py-3">{e.designation?.title ?? '—'}</td>
                <td className="px-4 py-3">{e.manager ? fullName(e.manager) : '—'}</td>
                <td className="px-4 py-3">{categoryLabel(e.category)}</td>
                <td className="px-4 py-3"><StatusBadge active={e.isActive} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex items-center justify-between text-sm text-slate-500">
        <span>{data.total} total</span>
        <Pager page={page} pages={pages} onChange={setPage} />
      </div>
    </div>
  );
}
