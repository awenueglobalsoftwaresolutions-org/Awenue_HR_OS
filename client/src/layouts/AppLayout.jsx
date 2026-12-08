import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronDown, ChevronRight, KeyRound, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings, Receipt, Megaphone, UserPlus, FileText, Briefcase } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { setCompanyTimezone } from '../lib/dates.js';
import { MODULES, canOpen } from '../config/modules.js';
import ChangePasswordModal from '../components/ChangePasswordModal.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import GlobalSearch from '../components/GlobalSearch.jsx';
import ErrorBoundary from '../components/ui/ErrorBoundary.jsx';

// Sidebar sections. A module not listed here appears under "More" so nothing is ever hidden.
const SECTIONS = [
  ['People', ['employees', 'organization', 'self-service']],
  ['Time & leave', ['time', 'shifts']],
  ['Hiring & onboarding', ['recruitment', 'onboarding']],
  ['Money & files', ['expenses', 'documents']],
  ['Communication', ['announcements']],
  ['Administration', ['access', 'settings', 'audit']],
];
const initialsOf = (email = '?') => email.split('@')[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
const readCollapsed = () => { try { return localStorage.getItem('awenue_sidebar') === 'collapsed'; } catch { return false; } };

function NavItem({ to, end, icon: Icon, label, badge, collapsed }) {
  return (
    <NavLink to={to} end={end} title={label} className={({ isActive }) => `relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition-colors ${isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}>
      {({ isActive }) => (
        <>
          {isActive && <span className="absolute inset-y-1.5 left-0 w-1 rounded-r-full bg-brand-600" aria-hidden="true" />}
          {Icon && <Icon size={18} className="shrink-0" />}
          <span className={`min-w-0 flex-1 truncate ${collapsed ? 'lg:hidden' : ''}`}>{label}</span>
          {badge}
        </>
      )}
    </NavLink>
  );
}

function QuickAdd({ can, onClose }) {
  const items = [
    can('employees.create') && { to: '/employees/new', icon: UserPlus, label: 'Add employee' },
    can('leave.self') && { to: '/time?tab=leave', icon: CalendarDays, label: 'Request leave' },
    can('expenses.self') && { to: '/expenses', icon: Receipt, label: 'New expense claim' },
    can('recruitment.manage') && { to: '/recruitment', icon: Briefcase, label: 'New job opening' },
    can('announcements.manage') && { to: '/announcements', icon: Megaphone, label: 'New announcement' },
    can('documents.manage') && { to: '/documents', icon: FileText, label: 'Upload document' },
  ].filter(Boolean);
  const navigate = useNavigate();
  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} aria-hidden="true" />
      <div role="menu" className="absolute right-0 z-40 mt-2 w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl animate-pop-in">
        {items.length === 0 && <p className="px-4 py-3 text-sm text-slate-500">Nothing to add from here yet.</p>}
        {items.map((i) => (
          <button key={i.to} role="menuitem" onClick={() => { onClose(); navigate(i.to); }} className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-sm text-slate-700 hover:bg-slate-50">
            <i.icon size={16} className="text-brand-600" /> {i.label}
          </button>
        ))}
      </div>
    </>
  );
}

export default function AppLayout() {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [company, setCompany] = useState({ name: '', tz: undefined });
  const [chatUnread, setChatUnread] = useState(0);
  const main = useRef(null);

  useEffect(() => {
    api('/settings').then((s) => { setCompany({ name: s.company.name, tz: s.general.timezone }); setCompanyTimezone(s.general.timezone); }).catch(() => {});
    const onUpdate = (e) => setCompany((c) => ({ ...c, name: e.detail }));
    window.addEventListener('company-updated', onUpdate);
    return () => window.removeEventListener('company-updated', onUpdate);
  }, []);

  useEffect(() => {
    if (!can('chat.use')) return undefined;
    const poll = () => { if (!document.hidden) api('/chat/unread').then((d) => setChatUnread(d.messages)).catch(() => {}); };
    poll();
    const t = setInterval(poll, 15000);
    return () => clearInterval(t);
  }, [can]);

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Changing screen closes the drawer and menus and starts at the top
  useEffect(() => { setMobileOpen(false); setMenuOpen(false); setAddOpen(false); main.current?.scrollTo({ top: 0 }); }, [location.pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => { try { localStorage.setItem('awenue_sidebar', c ? 'open' : 'collapsed'); } catch { /* storage may be blocked */ } return !c; });
  }, []);

  const usable = MODULES.filter((m) => m.status === 'available' && m.key !== 'dashboard' && canOpen(m, can));
  const pathOf = (m) => m.path ?? `/m/${m.key}`;
  const listed = new Set(SECTIONS.flatMap(([, keys]) => keys));
  const sections = SECTIONS
    .map(([title, keys]) => [title, keys.map((k) => usable.find((m) => m.key === k)).filter(Boolean)])
    .filter(([, items]) => items.length);
  const more = usable.filter((m) => !listed.has(m.key));
  const roadmap = MODULES.filter((m) => m.status !== 'available');

  // Breadcrumb: the module whose path matches the current screen
  const current = [{ key: 'dashboard', name: 'Dashboard', path: '/' }, ...MODULES]
    .filter((m) => m.path === location.pathname || (m.path && m.path !== '/' && location.pathname.startsWith(m.path)))
    .sort((a, b) => (b.path?.length ?? 0) - (a.path?.length ?? 0))[0];
  const todayLabel = new Date().toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: company.tz });

  return (
    <div className="flex h-dvh overflow-hidden bg-slate-50">
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 animate-fade-in lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-slate-200 bg-white transition-all duration-200 lg:static lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'}`}>
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
          <img src="/brand/awenue-mark.png" alt="" aria-hidden="true" className="h-9 w-9 shrink-0 object-contain" />
          <div className={`min-w-0 flex-1 leading-tight ${collapsed ? 'lg:hidden' : ''}`}>
            <p className="truncate text-sm font-semibold text-slate-900">Awenue HR OS</p>
            <p className="flex items-center gap-1.5 truncate text-xs text-slate-500"><span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-500" />{company.name || 'Your company'}</p>
          </div>
          <button onClick={toggleCollapsed} className="icon-btn hidden h-8 w-8 shrink-0 lg:inline-flex" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 pb-4" aria-label="Main">
          <div className="space-y-0.5 pt-3">
            <NavItem to="/" end icon={LayoutDashboard} label="Dashboard" collapsed={collapsed} />
          </div>
          {sections.map(([title, items]) => (
            <div key={title}>
              <p className={`px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${collapsed ? 'lg:hidden' : ''}`}>{title}</p>
              {collapsed && <div className="mx-3 my-3 hidden border-t border-slate-100 lg:block" />}
              <div className="space-y-0.5">
                {items.map((m) => (
                  <NavItem key={m.key} to={pathOf(m)} icon={m.icon} label={m.name} collapsed={collapsed}
                    badge={m.key === 'announcements' && chatUnread > 0 && <span className={`rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white ${collapsed ? 'lg:hidden' : ''}`}>{chatUnread > 99 ? '99+' : chatUnread}</span>} />
                ))}
              </div>
            </div>
          ))}
          {more.length > 0 && (
            <div className="space-y-0.5">
              <p className={`px-3 pb-1.5 pt-5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${collapsed ? 'lg:hidden' : ''}`}>More</p>
              {more.map((m) => <NavItem key={m.key} to={pathOf(m)} icon={m.icon} label={m.name} collapsed={collapsed} />)}
            </div>
          )}
          {roadmap.length > 0 && (
            <div className={`pt-5 ${collapsed ? 'lg:hidden' : ''}`}>
              <button onClick={() => setRoadmapOpen((o) => !o)} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600" aria-expanded={roadmapOpen}>
                <span>On the roadmap ({roadmap.length})</span><ChevronDown size={14} className={`transition-transform ${roadmapOpen ? 'rotate-180' : ''}`} />
              </button>
              {roadmapOpen && <div className="mt-1 space-y-0.5 opacity-70">{roadmap.map((m) => <NavItem key={m.key} to={`/m/${m.key}`} icon={m.icon} label={m.name} collapsed={false} />)}</div>}
            </div>
          )}
        </nav>

        <div className="shrink-0 border-t border-slate-200 p-3">
          <div className={`flex items-center gap-3 rounded-lg p-2 ${collapsed ? 'lg:justify-center' : ''}`}>
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{initialsOf(user.email)}</span>
            <div className={`min-w-0 flex-1 leading-tight ${collapsed ? 'lg:hidden' : ''}`}><p className="truncate text-sm font-medium text-slate-900">{user.email}</p><p className="truncate text-xs text-slate-500">{user.role}</p></div>
            {can('settings.manage') && <NavLink to="/settings" className={`icon-btn h-8 w-8 ${collapsed ? 'lg:hidden' : ''}`} aria-label="Company settings"><Settings size={16} /></NavLink>}
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-3 sm:px-5">
          <button onClick={() => setMobileOpen(true)} className="icon-btn lg:hidden" aria-label="Open menu"><Menu size={20} /></button>
          <nav className="hidden min-w-0 items-center gap-1.5 text-sm text-slate-500 md:flex" aria-label="Breadcrumb">
            <span>Workspace</span><ChevronRight size={14} className="shrink-0 text-slate-300" /><span className="truncate font-medium text-slate-900">{current?.name ?? 'Workspace'}</span>
          </nav>

          <button onClick={() => setSearchOpen(true)} className="ml-auto flex h-10 w-full max-w-md items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400 transition-colors hover:border-slate-300 hover:bg-white md:ml-4" aria-label="Search">
            <Search size={16} /><span className="flex-1 truncate text-left">Search modules and people…</span>
            <kbd className="hidden rounded border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] text-slate-400 sm:block">Ctrl K</kbd>
          </button>
          <span className="flex-1" />

          <span className="hidden items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600 xl:flex">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" /><CalendarDays size={14} className="text-slate-400" />{todayLabel}
          </span>

          <div className="relative">
            <button onClick={() => setAddOpen((o) => !o)} className="btn btn-primary btn-sm h-9 px-4" aria-haspopup="menu" aria-expanded={addOpen}><Plus size={15} /> Quick add</button>
            {addOpen && <QuickAdd can={can} onClose={() => setAddOpen(false)} />}
          </div>

          <NotificationBell />

          <div className="relative">
            <button onClick={() => setMenuOpen((o) => !o)} className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white py-1 pl-1 pr-2.5 hover:bg-slate-50" aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Account menu">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">{initialsOf(user.email)}</span>
              <span className="hidden text-left leading-tight md:block"><span className="block max-w-[10rem] truncate text-sm font-medium">{user.email}</span><span className="block text-xs text-slate-500">{user.role}</span></span>
              <ChevronDown size={14} className="hidden text-slate-400 md:block" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                <div role="menu" className="absolute right-0 z-40 mt-2 w-60 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-xl animate-pop-in">
                  <div className="border-b border-slate-100 px-4 py-3"><p className="truncate text-sm font-medium">{user.email}</p><p className="text-xs text-slate-500">{user.role}</p></div>
                  <button role="menuitem" onClick={() => { setMenuOpen(false); setPwOpen(true); }} className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"><KeyRound size={16} /> Change password</button>
                  <button role="menuitem" onClick={logout} className="flex w-full items-center gap-3 px-4 py-2.5 text-sm text-slate-700 hover:bg-slate-50"><LogOut size={16} /> Sign out</button>
                </div>
              </>
            )}
          </div>
        </header>

        <main ref={main} className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
          <ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>

      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}
