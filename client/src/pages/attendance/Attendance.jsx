import { useState } from 'react';
import { useAuth } from '../../lib/auth.jsx';
import MyAttendance from './MyAttendance.jsx';
import TeamCorrections from './TeamCorrections.jsx';
import DailyPanel from './DailyPanel.jsx';
import ReportPanel from './ReportPanel.jsx';

export default function Attendance() {
  const { can } = useAuth();
  const tabs = [
    can('attendance.self') && 'My attendance',
    can('attendance.approve') && 'Team corrections',
    can('attendance.manage') && 'Corrections',
    (can('attendance.read') || can('attendance.manage')) && 'Daily',
    (can('attendance.read') || can('attendance.manage')) && 'Monthly report',
  ].filter(Boolean);
  const [tab, setTab] = useState(tabs[0]);
  if (!tabs.length) return <p className="text-slate-500">You do not have access to this module.</p>;

  return (
    <div className="space-y-6">
      <h1 className="page-title">Attendance</h1>
      <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-slate-200" role="tablist">
        {tabs.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            className={`tab ${tab === t ? 'tab-active' : ''}`}>{t}</button>
        ))}
      </div>
      {tab === 'My attendance' && <MyAttendance />}
      {tab === 'Team corrections' && <TeamCorrections scope="team" />}
      {tab === 'Corrections' && <TeamCorrections scope="all" />}
      {tab === 'Daily' && <DailyPanel />}
      {tab === 'Monthly report' && <ReportPanel />}
    </div>
  );
}
