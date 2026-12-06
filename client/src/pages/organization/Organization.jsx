import { useState } from 'react';
import { useAuth } from '../../lib/auth.jsx';
import CrudPage from '../../components/CrudPage.jsx';
import OrgStructure from './OrgStructure.jsx';
import { categoryLabel } from '../../lib/constants.js';

const permission = 'organization.manage';
const dash = (v) => v || '—';
const count = (r) => r._count?.employees ?? 0;

const LISTS = {
  Departments: {
    title: 'Departments', noun: 'Department', endpoint: '/org/departments', permission,
    columns: [
      { label: 'Name', render: (r) => r.name },
      { label: 'Code', render: (r) => dash(r.code) },
      { label: 'Reports into', render: (r) => dash(r.parent?.name) },
      { label: 'People', render: count },
    ],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'code', label: 'Code' },
      { name: 'parentId', label: 'Reports into', type: 'select', optionsFrom: '/org/departments' },
    ],
  },
  'Job titles': {
    title: 'Job titles', noun: 'Job title', endpoint: '/org/designations', permission,
    columns: [
      { label: 'Title', render: (r) => r.title },
      { label: 'Level', render: (r) => r.level ?? '—' },
      { label: 'People', render: count },
    ],
    fields: [
      { name: 'title', label: 'Title', required: true },
      { name: 'level', label: 'Level (0 = most senior)', type: 'number' },
    ],
  },
  Teams: {
    title: 'Teams', noun: 'Team', endpoint: '/org/teams', permission,
    filter: { name: 'departmentId', label: 'All departments', optionsFrom: '/org/departments' },
    columns: [
      { label: 'Name', render: (r) => r.name },
      { label: 'Department', render: (r) => r.department?.name },
      { label: 'People', render: count },
    ],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'departmentId', label: 'Department', type: 'select', required: true, optionsFrom: '/org/departments' },
    ],
  },
  Locations: {
    title: 'Locations', noun: 'Location', endpoint: '/org/locations', permission,
    columns: [
      { label: 'Name', render: (r) => r.name },
      { label: 'City', render: (r) => dash(r.city) },
      { label: 'Country', render: (r) => dash(r.country) },
      { label: 'People', render: count },
    ],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'address', label: 'Address' },
      { name: 'city', label: 'City' },
      { name: 'country', label: 'Country' },
    ],
  },
};
const TABS = ['Structure', ...Object.keys(LISTS)];

export default function Organization() {
  const { can } = useAuth();
  const tabs = can('organization.read') ? TABS : [];
  const [tab, setTab] = useState('Structure');
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;
  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header>
        <h1 className="page-title">Organization</h1>
        <p className="page-subtitle">How the company is divided, who leads whom, and where people work.</p>
      </header>
      <nav className="flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist" aria-label="Organization sections">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)} className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </nav>
      {tab === 'Structure' ? <OrgStructure /> : <CrudPage key={tab} {...LISTS[tab]} />}
    </div>
  );
}
