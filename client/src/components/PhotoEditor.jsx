import { useState } from 'react';
import { Camera, Trash2 } from 'lucide-react';
import { api, tokenStore } from '../lib/api.js';
import { forgetPhoto, usePhoto } from '../lib/photos.js';
import { useToast } from './ui/Toast.jsx';
import Avatar from './ui/Avatar.jsx';

// The person's photo with a change button. Shown only where the viewer may change it.
export default function PhotoEditor({ employeeId, name, size = 'xl', canEdit }) {
  const toast = useToast();
  const photo = usePhoto(employeeId);
  const [busy, setBusy] = useState(false);
  const upload = async (file) => {
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast.error('Photo is too large (maximum 2 MB)'); return; }
    setBusy(true);
    try {
      const res = await fetch(`/api/employees/${employeeId}/photo`, { method: 'POST', headers: { Authorization: `Bearer ${tokenStore.get()}`, 'Content-Type': file.type || 'application/octet-stream' }, body: file });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Upload failed');
      toast.success('Photo updated'); forgetPhoto(employeeId);
    } catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    setBusy(true);
    try { await api(`/employees/${employeeId}/photo`, { method: 'DELETE' }); toast.success('Photo removed'); forgetPhoto(employeeId); }
    catch (e) { toast.error(e.message); } finally { setBusy(false); }
  };
  return (
    <div className="relative inline-block">
      <Avatar name={name} seed={employeeId} employeeId={employeeId} size={size} className={busy ? 'opacity-60' : ''} />
      {canEdit && (
        <div className="absolute -bottom-1 -right-1 flex gap-1">
          <label className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-slate-50 hover:text-slate-900" title={photo ? 'Change photo' : 'Add photo'}>
            <Camera size={14} /><span className="sr-only">{photo ? 'Change photo' : 'Add photo'}</span>
            <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy} onChange={(e) => { upload(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {photo && (
            <button type="button" onClick={remove} disabled={busy} className="flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm transition-colors hover:bg-red-50 hover:text-red-600" aria-label="Remove photo" title="Remove photo">
              <Trash2 size={14} />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
