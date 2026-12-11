import { Link } from 'react-router-dom';
import { UserCircle, Users } from 'lucide-react';
import { useAuth } from '../../lib/auth.jsx';

export default function UnlinkedEmployeeNotice({ feature = 'this section' }) {
  const { user, can } = useAuth();
  return (
    <div className="card flex flex-col items-start justify-between gap-4 p-6 sm:flex-row sm:items-center">
      <div className="flex items-start gap-3.5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <UserCircle size={20} />
        </span>
        <div>
          <h3 className="text-sm font-semibold text-slate-900">Your account is not linked to an employee record</h3>
          <p className="mt-1 text-sm text-slate-500">
            Signed in as <span className="font-medium text-slate-700">{user?.email}</span> ({user?.role}). Link this login to an employee profile to use {feature}.
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {can('employees.read') && (
          <Link to="/employees" className="btn btn-secondary btn-sm">
            <Users size={14} /> Open People
          </Link>
        )}
        <Link to="/profile" className="btn btn-primary btn-sm">
          View profile
        </Link>
      </div>
    </div>
  );
}
