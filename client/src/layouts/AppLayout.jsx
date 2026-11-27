import { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronDown, KeyRound, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search } from 'lucide-react';
import { api } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { setCompanyTimezone } from '../lib/dates.js';
import { MODULES, canOpen } from '../config/modules.js';
import ChangePasswordModal from '../components/ChangePasswordModal.jsx';
import NotificationBell from '../components/NotificationBell.jsx';
import GlobalSearch from '../components/GlobalSearch.jsx';
import ErrorBoundary from '../components/ui/ErrorBoundary.jsx';

const linkCls = ({ isActive }) =>
  `group flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`;
const initialsOf = (email = '?') => email.split('@')[0].split(/[._-]/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('') || '?';
const readCollapsed = () => { try { return localStorage.getItem('awenue_sidebar') === 'collapsed'; } catch { return false; } };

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

  // Ctrl/Cmd + K opens search from anywhere
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearchOpen((o) => !o); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  // Moving to another screen closes the drawer and menu and starts at the top
  useEffect(() => { setMobileOpen(false); setMenuOpen(false); main.current?.scrollTo({ top: 0 }); }, [location.pathname]);

  const toggleCollapsed = useCallback(() => {
    setCollapsed((c) => { try { localStorage.setItem('awenue_sidebar', c ? 'open' : 'collapsed'); } catch { /* storage may be blocked */ } return !c; });
  }, []);

  const usable = MODULES.filter((m) => m.status === 'available' && m.key !== 'dashboard' && canOpen(m, can));
  const roadmap = MODULES.filter((m) => m.status !== 'available');
  const label = (text) => (collapsed ? 'lg:hidden' : '') + (text ? ` ${text}` : '');

  const navItem = (m, to, extra) => (
    <NavLink key={m.key} to={to} end={to === '/'} className={linkCls} title={m.name}>
      <m.icon size={18} className="shrink-0" />
      <span className={`truncate ${collapsed ? 'lg:hidden' : ''}`}>{m.name}</span>
      {extra}
    </NavLink>
  );

  return (
    <div className="flex h-dvh overflow-hidden bg-slate-50">
      {mobileOpen && <div className="fixed inset-0 z-30 bg-slate-900/40 animate-fade-in lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden="true" />}

      <aside className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col border-r border-slate-200 bg-white transition-all duration-200 lg:static lg:translate-x-0 ${mobileOpen ? 'translate-x-0' : '-translate-x-full'} ${collapsed ? 'lg:w-[4.5rem]' : 'lg:w-72'}`}>
        <div className="flex h-14 shrink-0 items-center gap-3 border-b border-slate-200 px-4">
          <span className="logo-mark h-8 w-8 rounded-lg text-sm" aria-hidden="true">A</span>
          <span className={`truncate text-base font-semibold tracking-tight ${label()}`}>Awenue HR OS</span>
        </div>

        <nav className="flex-1 space-y-0.5 overflow-y-auto p-3" aria-label="Main">
          {navItem({ key: 'home', name: 'Home', icon: LayoutDashboard }, '/')}
          {usable.length > 0 && <p className={`px-3 pb-1 pt-4 text-[11px] font-semibold uppercase tracking-wider text-slate-400 ${collapsed ? 'lg:hidden' : ''}`}>Workspace</p>}
          {collapsed && usable.length > 0 && <div className="mx-3 my-2 hidden border-t border-slate-100 lg:block" />}
          {usable.map((m) => navItem(m, m.path ?? `/m/${m.key}`,
            m.key === 'announcements' && chatUnread > 0 && (
              <span className={`ml-auto rounded-full bg-green-500 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-white ${collapsed ? 'lg:hidden' : ''}`}>{chatUnread > 99 ? '99+' : chatUnread}</span>
            )))}

          {roadmap.length > 0 && (
            <div className={`pt-4 ${collapsed ? 'lg:hidden' : ''}`}>
              <button onClick={() => setRoadmapOpen((o) => !o)} className="flex w-full items-center justify-between rounded-lg px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400 hover:text-slate-600" aria-expanded={roadmapOpen}>
                <span>On the roadmap ({roadmap.length})</span>
                <ChevronDown size={14} className={`transition-transform ${roadmapOpen ? 'rotate-180' : ''}`} />
              </button>
              {roadmapOpen && <div className="mt-1 space-y-0.5 opacity-70">{roadmap.map((m) => navItem(m, `/m/${m.key}`))}</div>}
            </div>
          )}
        </nav>

        <div className="hidden shrink-0 border-t border-slate-200 p-3 lg:block">
          <button onClick={toggleCollapsed} className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-500 hover:bg-slate-100" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
            {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}<span className={collapsed ? 'hidden' : ''}>Collapse</span>
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-slate-200 bg-white px-3 sm:gap-3 sm:px-6">
          <button onClick={() => setMobileOpen(true)} className="icon-btn lg:hidden" aria-label="Open menu"><Menu size={20} /></button>
          <span className="hidden max-w-[14rem] truncate text-sm font-medium text-slate-600 md:block">{company}</span>

          <button onClick={() => setSearchOpen(true)} className="ml-auto flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-400 transition-colors hover:border-slate-300 hover:bg-white sm:ml-4 sm:w-64 lg:w-80" aria-label="Search">
            <Search size={15} /><span className="hidden flex-1 text-left sm:block">Search…</span><kbd className="hidden rounded border border-slate-200 bg-white px-1.5 text-[11px] sm:block">Ctrl K</kbd>
          </button>
          <span className="hidden flex-1 sm:block" />

          <NotificationBell />

          <div className="relative">
            <button onClick={() => setMenuOpen((o) => !o)} className="flex items-center gap-2 rounded-lg p-1 pr-2 hover:bg-slate-100" aria-haspopup="menu" aria-expanded={menuOpen} aria-label="Account menu">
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

        <main ref={main} className="flex-1 overflow-y-auto p-4 sm:p-6">
          <ErrorBoundary key={location.pathname}><Outlet /></ErrorBoundary>
        </main>
      </div>

      {searchOpen && <GlobalSearch onClose={() => setSearchOpen(false)} />}
      {pwOpen && <ChangePasswordModal onClose={() => setPwOpen(false)} />}
    </div>
  );
}
