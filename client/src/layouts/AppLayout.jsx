import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  ChevronDown, ChevronLeft, ChevronRight, Clock, HelpCircle, KeyRound, LayoutDashboard, LogOut, Menu, Search,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { setCompanyTimezone } from '../lib/dates.js';
import { GROUPS, MODULES, canOpen } from '../config/modules.js';
import ChangePasswordModal from '../components/ChangePasswordModal.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import GlobalSearch from '../components/GlobalSearch.jsx';
import ErrorBoundary from '../components/ui/ErrorBoundary.jsx';

const linkCls = (collapsed) => ({ isActive }) =>
  `group flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium transition duration-150 ${
    collapsed ? 'lg:justify-center lg:px-0' : ''
  } ${
    isActive
      ? 'bg-brand-600 text-white shadow-sm'
      : 'text-ink-600 hover:bg-ink-50/90 hover:text-ink-900'
  }`;

const initialsOf = (email = '?') =>
  email.split('@')[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';

const readCollapsed = () => {
  try { return localStorage.getItem('awenue_sidebar') === 'collapsed'; } catch { return false; }
};

export default function AppLayout() {
  const { user, logout, can } = useAuth();
  const location = useLocation();
  const [collapsed, setCollapsed] = useState(readCollapsed);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [pwOpen, setPwOpen] = useState(false);
  const [company, setCompany] = useState('');
  const [chatUnread, setChatUnread] = useState(0);
  const main = useRef(null);

  useEffect(() => {
    api('/settings').then((s) => { setCompany(s.company.name); setCompanyTimezone(s.general.timezone); }).catch(() => {});
    const onUpdate = (e) => setCompany(e.detail);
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
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((o) => !o);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    setMobileOpen(false);
    setMenuOpen(false);
    main.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => {
      try { localStorage.setItem('awenue_sidebar', c ? 'open' : 'collapsed'); } catch { /* ignore */ }
      return !c;
    });
  }, []);

  const usable = MODULES.filter((m) => m.status === 'available' && m.key !== 'dashboard' && canOpen(m, can));
  const roadmap = MODULES.filter((m) => m.status !== 'available');
  const todayLabel = new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const quickAction = can('attendance.self')
    ? { to: '/attendance', label: 'Attendance', icon: Clock }
    : can('employees.create')
      ? { to: '/employees/new', label: 'Add employee', icon: LayoutDashboard }
      : { to: '/self-service', label: 'My profile', icon: LayoutDashboard };

  const navItem = (m, to, extra) => (
    <NavLink key={m.key} to={to} end={to === '/'} className={linkCls(collapsed)} title={m.name}>
      <m.icon className="h-[18px] w-[18px] shrink-0" />
      <span className={`truncate ${collapsed ? 'lg:sr-only' : ''}`}>{m.name}</span>
      {extra}
    </NavLink>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-ink-50">
      {mobileOpen && (
        <div
          className="fixed inset-0 z-30 bg-ink-900/40 backdrop-blur-[1px] animate-fade-in lg:hidden"
          onClick={() => setMobileOpen(false)}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-[260px] flex-col border-r border-ink-100 bg-white transition-all duration-200 lg:static lg:translate-x-0 ${
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'
        } ${collapsed ? 'lg:w-[76px]' : 'lg:w-[260px]'}`}
      >
        <button
          type="button"
          onClick={toggleCollapsed}
          className="absolute -right-3 top-4 z-10 hidden h-6 w-6 items-center justify-center rounded-full border border-ink-200 bg-white text-ink-500 shadow-sm transition hover:text-ink-900 lg:flex"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>

        <div className={`flex h-14 shrink-0 items-center gap-3 border-b border-ink-100 px-4 ${collapsed ? 'lg:justify-center lg:px-2' : ''}`}>
          <span className="logo-mark h-8 w-8 text-sm" aria-hidden="true">A</span>
          <div className={`min-w-0 flex-1 ${collapsed ? 'lg:hidden' : ''}`}>
            <p className="truncate font-display text-base font-bold tracking-tight text-ink-900">Awenue HR OS</p>
            {company && <p className="truncate text-[11px] text-ink-400">{company}</p>}
          </div>
        </div>

        <nav className="flex-1 space-y-4 overflow-y-auto p-3" aria-label="Main">
          <div className="space-y-0.5">
            {navItem({ key: 'home', name: 'Home', icon: LayoutDashboard }, '/')}
          </div>

          {GROUPS.map((g) => {
            const items = usable.filter((m) => m.group === g.id);
            if (!items.length) return null;
            return (
              <div key={g.id} className="space-y-0.5">
                <p className={`px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400 ${collapsed ? 'lg:hidden' : ''}`}>
                  {g.label}
                </p>
                {collapsed && <div className="mx-3 my-2 hidden border-t border-ink-100 lg:block" />}
                {items.map((m) =>
                  navItem(
                    m,
                    m.path ?? `/m/${m.key}`,
                    m.key === 'announcements' && chatUnread > 0 && (
                      <span className={`ml-auto rounded-full bg-red-500 px-1.5 text-[11px] font-bold leading-5 text-white ${collapsed ? 'lg:hidden' : ''}`}>
                        {chatUnread > 99 ? '99+' : chatUnread}
                      </span>
                    ),
                  ),
                )}
              </div>
            );
          })}

          {roadmap.length > 0 && (
            <div className={`pt-1 ${collapsed ? 'lg:hidden' : ''}`}>
              <button
                type="button"
                onClick={() => setRoadmapOpen((o) => !o)}
                className="flex w-full items-center justify-between rounded-xl px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400 hover:text-ink-700"
                aria-expanded={roadmapOpen}
              >
                <span>On the roadmap ({roadmap.length})</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${roadmapOpen ? 'rotate-180' : ''}`} />
              </button>
              {roadmapOpen && (
                <div className="mt-1 space-y-0.5 opacity-80">
                  {roadmap.map((m) => navItem(m, `/m/${m.key}`))}
                </div>
              )}
            </div>
          )}
        </nav>

        <div className={`shrink-0 space-y-2 border-t border-ink-100 p-3 ${collapsed ? 'lg:hidden' : ''}`}>
          <div className="flex items-center gap-2.5 rounded-xl border border-ink-100 bg-ink-50/60 p-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
              {initialsOf(user.email)}
            </span>
            <div className="min-w-0 flex-1 leading-tight">
              <p className="truncate text-xs font-semibold text-ink-900">{user.email}</p>
              <p className="truncate text-[11px] text-ink-500">{user.role}</p>
            </div>
          </div>
          <Link to="/self-service" className="flex items-center gap-2 rounded-xl border border-ink-100 bg-ink-50/60 px-2.5 py-2 text-xs text-ink-600 transition hover:bg-ink-100/70 hover:text-ink-900">
            <HelpCircle className="h-4 w-4 shrink-0 text-brand-500" />
            <span className="truncate">Employee self-service &amp; help</span>
          </Link>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="relative z-30 flex h-14 shrink-0 items-center gap-2 border-b border-ink-100 bg-white/95 px-4 sm:gap-3 sm:px-6">
          <button type="button" onClick={() => setMobileOpen(true)} className="btn-ghost !p-2 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>

          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="flex h-9 flex-1 items-center gap-2 rounded-xl border border-ink-200/70 bg-ink-50/70 px-3 text-sm text-ink-400 transition duration-150 hover:border-ink-300 hover:bg-white sm:max-w-xs md:max-w-sm"
            aria-label="Search"
          >
            <Search className="h-4 w-4 shrink-0" />
            <span className="flex-1 truncate text-left">Search modules or employees…</span>
            <kbd className="hidden rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-[10px] font-medium text-ink-500 sm:inline-block">Ctrl K</kbd>
          </button>

          <span className="hidden flex-1 sm:block" />

          <span className="hidden rounded-full border border-ink-100 bg-ink-50 px-3 py-1 text-xs font-medium text-ink-600 xl:inline-flex">
            {todayLabel}
          </span>

          <Link to={quickAction.to} className="btn btn-primary !py-1.5 text-xs">
            <quickAction.icon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{quickAction.label}</span>
          </Link>

          <NotificationBell />

          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              className="flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-ink-50"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="Account menu"
            >
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-800">
                {initialsOf(user.email)}
              </span>
              <span className="hidden text-left leading-tight md:block">
                <span className="block max-w-[9.5rem] truncate text-sm font-medium text-ink-900">{user.email}</span>
                <span className="block text-[11px] text-ink-500">{user.role}</span>
              </span>
              <ChevronDown className="hidden h-3.5 w-3.5 text-ink-400 md:block" />
            </button>
            {menuOpen && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setMenuOpen(false)} aria-hidden="true" />
                <div role="menu" className="absolute right-0 z-40 mt-2 w-60 rounded-2xl border border-ink-100 bg-white p-1.5 shadow-pop animate-fade-up">
                  <div className="mb-1 border-b border-ink-100 px-3 py-2.5">
                    <p className="truncate text-sm font-semibold text-ink-900">{user.email}</p>
                    <p className="text-xs text-ink-500">{user.role}</p>
                  </div>
                  <button
                    role="menuitem"
                    onClick={() => { setMenuOpen(false); setPwOpen(true); }}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-700 hover:bg-brand-50 hover:text-brand-800"
                  >
                    <KeyRound className="h-4 w-4 text-ink-400" /> Change password
                  </button>
                  <button
                    role="menuitem"
                    onClick={logout}
                    className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-sm text-ink-700 hover:bg-brand-50 hover:text-brand-800"
                  >
                    <LogOut className="h-4 w-4 text-ink-400" /> Sign out
                  </button>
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
