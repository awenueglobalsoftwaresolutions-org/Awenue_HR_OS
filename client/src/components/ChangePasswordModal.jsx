import { useState } from 'react';
import { api, tokenStore } from '../lib/api.js';
import { inputCls } from '../lib/constants.js';
import { Modal } from './ui/Modal.jsx';
import { useToast } from './ui/Toast.jsx';

export default function ChangePasswordModal({ onClose }) {
  const toast = useToast();
  const [v, setV] = useState({ current: '', next: '', confirm: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setV((s) => ({ ...s, [k]: e.target.value }));

  const submit = async (e) => {
    e.preventDefault();
    if (v.next !== v.confirm) return setError('New passwords do not match');
    setBusy(true); setError('');
    try {
      const { token } = await api('/auth/change-password', { method: 'POST', body: { currentPassword: v.current, newPassword: v.next } });
      tokenStore.set(token); // other sessions are signed out; keep this one
      toast.success('Password changed');
      onClose();
    } catch (err) { setError(err.details?.map((d) => d.message).join('; ') || err.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Change password" onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
        <input required type="password" autoComplete="current-password" placeholder="Current password" value={v.current} onChange={set('current')} className={inputCls} />
        <input required minLength={10} type="password" autoComplete="new-password" placeholder="New password (min 10 characters)" value={v.next} onChange={set('next')} className={inputCls} />
        <input required minLength={10} type="password" autoComplete="new-password" placeholder="Confirm new password" value={v.confirm} onChange={set('confirm')} className={inputCls} />
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="btn btn-secondary">Cancel</button>
          <button disabled={busy} className="btn btn-primary">{busy ? 'Saving…' : 'Change password'}</button>
        </div>
      </form>
    </Modal>
  );
}
