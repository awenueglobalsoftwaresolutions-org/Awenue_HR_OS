import {
  LayoutDashboard, Users, Network, UserPlus, ClipboardCheck, Clock, CalendarDays, CalendarClock, Wallet,
  Receipt, Target, ListChecks, GraduationCap, FolderOpen, Laptop, UserCircle, Megaphone, LogOut,
  BarChart3, Workflow, ShieldCheck, Settings, ScrollText,
} from 'lucide-react';

// Single source of truth for navigation. Only mark `available` when the module is operational.
export const STATUS = { available: 'Available', development: 'In Development', soon: 'Coming Soon' };

export const GROUPS = [
  { id: 'people', label: 'People' },
  { id: 'time', label: 'Time & Pay' },
  { id: 'workplace', label: 'Workplace' },
  { id: 'management', label: 'Management' },
];

export const MODULES = [
  { key: 'dashboard', group: 'people', name: 'Dashboard', icon: LayoutDashboard, status: 'available', path: '/' },
  { key: 'employees', group: 'people', name: 'Employee & People Management', icon: Users, status: 'available', path: '/employees', perm: ['employees.read'] },
  { key: 'organization', group: 'people', name: 'Organization Management', icon: Network, status: 'available', path: '/organization', perm: ['organization.read', 'organization.manage'] },
  { key: 'recruitment', group: 'people', name: 'Recruitment & ATS', icon: UserPlus, status: 'available', path: '/recruitment', perm: ['recruitment.read', 'recruitment.manage'] },
  { key: 'onboarding', group: 'people', name: 'Onboarding', icon: ClipboardCheck, status: 'available', path: '/onboarding', perm: ['onboarding.self', 'onboarding.manage'] },
  { key: 'attendance', group: 'time', name: 'Attendance', icon: Clock, status: 'available', path: '/attendance', perm: ['attendance.self', 'attendance.read', 'attendance.manage'] },
  { key: 'leave', group: 'time', name: 'Leave Management', icon: CalendarDays, status: 'available', path: '/leave', perm: ['leave.self', 'leave.read', 'leave.approve', 'leave.manage'] },
  { key: 'shifts', group: 'time', name: 'Shift & Schedule Management', icon: CalendarClock, status: 'available', path: '/shifts', perm: ['shifts.self', 'shifts.read', 'shifts.manage'] },
  { key: 'payroll', group: 'time', name: 'Payroll', icon: Wallet, status: 'soon' },
  { key: 'expenses', group: 'workplace', name: 'Expense & Reimbursement', icon: Receipt, status: 'available', path: '/expenses', perm: ['expenses.self', 'expenses.approve', 'expenses.manage'] },
  { key: 'performance', group: 'people', name: 'Performance Management', icon: Target, status: 'soon' },
  { key: 'tasks', group: 'workplace', name: 'Task & Work Management', icon: ListChecks, status: 'soon' },
  { key: 'learning', group: 'people', name: 'Learning & Development', icon: GraduationCap, status: 'soon' },
  { key: 'documents', group: 'workplace', name: 'Document Management', icon: FolderOpen, status: 'available', path: '/documents', perm: ['documents.read', 'documents.manage'] },
  { key: 'assets', group: 'workplace', name: 'Asset Management', icon: Laptop, status: 'soon' },
  { key: 'self-service', group: 'workplace', name: 'Employee Self-Service', icon: UserCircle, status: 'available', path: '/self-service', perm: ['profile.self'] },
  { key: 'announcements', group: 'workplace', name: 'Communication & Announcements', icon: Megaphone, status: 'available', path: '/announcements', perm: ['announcements.read', 'chat.use'] },
  { key: 'offboarding', group: 'people', name: 'Offboarding', icon: LogOut, status: 'soon' },
  { key: 'reports', group: 'management', name: 'Reports & Analytics', icon: BarChart3, status: 'development' },
  { key: 'automation', group: 'management', name: 'Notifications & Workflow Automation', icon: Workflow, status: 'development' },
  { key: 'access', group: 'management', name: 'Roles & Access Control', icon: ShieldCheck, status: 'available', path: '/access', perm: ['users.read', 'users.manage', 'roles.manage'] },
  { key: 'settings', group: 'management', name: 'Company Settings', icon: Settings, status: 'available', path: '/settings', perm: ['settings.manage'] },
  { key: 'audit', group: 'management', name: 'Audit Logs & Compliance', icon: ScrollText, status: 'development' },
];

// Anyone may open a module with no `perm`; otherwise at least one listed permission is needed.
export const canOpen = (m, can) => !m.perm || m.perm.some((p) => can(p));
