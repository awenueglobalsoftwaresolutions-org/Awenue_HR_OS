import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import AppLayout from '../layouts/AppLayout.jsx';
import Login from '../pages/Login.jsx';
import ModuleStatus from '../pages/ModuleStatus.jsx';
import Organization from '../pages/organization/Organization.jsx';
import EmployeeList from '../pages/employees/EmployeeList.jsx';
import EmployeeForm from '../pages/employees/EmployeeForm.jsx';
import EmployeeProfile from '../pages/employees/EmployeeProfile.jsx';
import AccessControl from '../pages/access/AccessControl.jsx';
import Settings from '../pages/settings/Settings.jsx';
import TimeLeave from '../pages/time/TimeLeave.jsx';
import Shifts from '../pages/shifts/Shifts.jsx';
import Onboarding from '../pages/onboarding/Onboarding.jsx';
import Dashboard from '../pages/dashboard/Dashboard.jsx';
import Communication from '../pages/communication/Communication.jsx';
import SelfService from '../pages/selfservice/SelfService.jsx';
import Profile from '../pages/profile/Profile.jsx';
import Documents from '../pages/documents/Documents.jsx';
import Expenses from '../pages/expenses/Expenses.jsx';
import Recruitment from '../pages/recruitment/Recruitment.jsx';

function Protected({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <div className="flex h-dvh items-center justify-center"><p className="loading loading">Loading…</p></div>;
  return user ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const { user, loading } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={!loading && user ? <Navigate to="/" replace /> : <Login />} />
      <Route element={<Protected><AppLayout /></Protected>}>
        <Route index element={<Dashboard />} />
        <Route path="organization" element={<Organization />} />
        <Route path="employees" element={<EmployeeList />} />
        <Route path="employees/new" element={<EmployeeForm />} />
        <Route path="employees/:id" element={<EmployeeProfile />} />
        <Route path="employees/:id/edit" element={<EmployeeForm />} />
        <Route path="access" element={<AccessControl />} />
        <Route path="settings" element={<Settings />} />
        <Route path="time" element={<TimeLeave />} />
        <Route path="leave" element={<Navigate to="/time?tab=leave" replace />} />
        <Route path="attendance" element={<Navigate to="/time" replace />} />
        <Route path="shifts" element={<Shifts />} />
        <Route path="onboarding" element={<Onboarding />} />
        <Route path="announcements" element={<Communication />} />
        <Route path="self-service" element={<SelfService />} />
        <Route path="profile" element={<Profile />} />
        <Route path="documents" element={<Documents />} />
        <Route path="expenses" element={<Expenses />} />
        <Route path="recruitment" element={<Recruitment />} />
        <Route path="m/:key" element={<ModuleStatus />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
