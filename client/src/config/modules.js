import {
  LayoutDashboard, Users, Network, UserPlus, ClipboardCheck, Clock, CalendarDays, CalendarClock, Wallet,
  Receipt, Target, ListChecks, GraduationCap, FolderOpen, Laptop, UserCircle, Megaphone, LogOut,
  BarChart3, Workflow, ShieldCheck, Settings, ScrollText,
} from 'lucide-react';

// Single source of truth for navigation. Only mark `available` when the module is operational.
export const STATUS = { available: 'Available', development: 'In Development', soon: 'Coming Soon' };

export const MODULES = [
  { key: 'dashboard', name: 'Dashboard', icon: LayoutDashboard, status: 'available', path: '/' },
  { key: 'employees', name: 'Employee & People Management', icon: Users, status: 'available', path: '/employees', perm: ['employees.read'] },
  { key: 'organization', name: 'Organization Management', icon: Network, status: 'available', path: '/organization', perm: ['organization.read', 'organization.manage'] },
  { key: 'recruitment', name: 'Recruitment & ATS', icon: UserPlus, status: 'available', path: '/recruitment', perm: ['recruitment.read', 'recruitment.manage'] },
  { key: 'onboarding', name: 'Onboarding', icon: ClipboardCheck, status: 'available', path: '/onboarding', perm: ['onboarding.self', 'onboarding.manage'] },
  { key: 'attendance', name: 'Attendance', icon: Clock, status: 'available', path: '/attendance', perm: ['attendance.self', 'attendance.read', 'attendance.manage'] },
  { key: 'leave', name: 'Leave Management', icon: CalendarDays, status: 'available', path: '/leave', perm: ['leave.self', 'leave.read', 'leave.approve', 'leave.manage'] },
  { key: 'shifts', name: 'Shift & Schedule Management', icon: CalendarClock, status: 'available', path: '/shifts', perm: ['shifts.self', 'shifts.read', 'shifts.manage'] },
  { key: 'payroll', name: 'Payroll', icon: Wallet, status: 'soon' },
  { key: 'expenses', name: 'Expense & Reimbursement', icon: Receipt, status: 'available', path: '/expenses', perm: ['expenses.self', 'expenses.approve', 'expenses.manage'] },
  { key: 'performance', name: 'Performance Management', icon: Target, status: 'soon' },
  { key: 'tasks', name: 'Task & Work Management', icon: ListChecks, status: 'soon' },
  { key: 'learning', name: 'Learning & Development', icon: GraduationCap, status: 'soon' },
  { key: 'documents', name: 'Document Management', icon: FolderOpen, status: 'available', path: '/documents', perm: ['documents.read', 'documents.manage'] },
  { key: 'assets', name: 'Asset Management', icon: Laptop, status: 'soon' },
  { key: 'self-service', name: 'Employee Self-Service', icon: UserCircle, status: 'available', path: '/self-service', perm: ['profile.self'] },
  { key: 'announcements', name: 'Communication & Announcements', icon: Megaphone, status: 'available', path: '/announcements', perm: ['announcements.read', 'chat.use'] },
  { key: 'offboarding', name: 'Offboarding', icon: LogOut, status: 'soon' },
  { key: 'reports', name: 'Reports & Analytics', icon: BarChart3, status: 'development' },
  { key: 'automation', name: 'Notifications & Workflow Automation', icon: Workflow, status: 'development' },
  { key: 'access', name: 'Roles & Access Control', icon: ShieldCheck, status: 'available', path: '/access', perm: ['users.read', 'users.manage', 'roles.manage'] },
  { key: 'settings', name: 'Company Settings', icon: Settings, status: 'available', path: '/settings', perm: ['settings.manage'] },
  { key: 'audit', name: 'Audit Logs & Compliance', icon: ScrollText, status: 'development' },
];

// Anyone may open a module with no `perm`; otherwise at least one listed permission is needed.
export const canOpen = (m, can) => !m.perm || m.perm.some((p) => can(p));
