import { useState } from 'react';
import { Network } from 'lucide-react';
import CrudPage from '../../components/CrudPage.jsx';
import PageHeader from '../../components/common/PageHeader.jsx';
import Hierarchy from './Hierarchy.jsx';

const permission = 'organization.manage';
const dash = (v) => v || '—';
const count = (r) => r._count?.employees ?? 0;

const TABS = {
  Departments: {
    title: 'Departments', noun: 'Department', endpoint: '/org/departments', permission,
    columns: [
      { label: 'Name', render: (r) => r.name },
      { label: 'Code', render: (r) => dash(r.code) },
      { label: 'Parent', render: (r) => dash(r.parent?.name) },
      { label: 'Employees', render: count },
    ],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'code', label: 'Code' },
      { name: 'parentId', label: 'Parent department', type: 'select', optionsFrom: '/org/departments' },
    ],
  },
  Designations: {
    title: 'Designations', noun: 'Designation', endpoint: '/org/designations', permission,
    columns: [
      { label: 'Title', render: (r) => r.title },
      { label: 'Level', render: (r) => r.level ?? '—' },
      { label: 'Employees', render: count },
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
      { label: 'Employees', render: count },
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
      { label: 'Employees', render: count },
    ],
    fields: [
      { name: 'name', label: 'Name', required: true },
      { name: 'address', label: 'Address' },
      { name: 'city', label: 'City' },
      { name: 'country', label: 'Country' },
    ],
  },
};
const TAB_NAMES = [...Object.keys(TABS), 'Hierarchy'];

export default function Organization() {
  const [tab, setTab] = useState('Departments');
  return (
    <div className="mx-auto max-w-7xl space-y-5 animate-fade-up">
      <PageHeader icon={Network} title="Organization" subtitle="Departments, designations, teams, locations, and reporting hierarchy." />
      <div role="tablist" className="flex gap-1 overflow-x-auto border-b border-ink-200">
        {TAB_NAMES.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>
            {t}
          </button>
        ))}
      </div>
      {tab === 'Hierarchy' ? <Hierarchy /> : <CrudPage key={tab} {...TABS[tab]} />}
    </div>
  );
}
