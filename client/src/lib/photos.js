import { useEffect, useState } from 'react';
import { tokenStore } from './api.js';

// One request per person per session. Photos are fetched with the bearer token and turned into object URLs.
// A person without a photo is cached as null, so their initials show without asking again.
const cache = new Map();

export function loadPhoto(id) {
  if (!id) return Promise.resolve(null);
  if (!cache.has(id)) {
    cache.set(id, fetch(`/api/employees/${id}/photo`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } })
      .then(async (r) => (r.ok ? URL.createObjectURL(await r.blob()) : null))
      .catch(() => null));
  }
  return cache.get(id);
}

// Call after a photo is uploaded or removed so every avatar of that person refreshes.
export function forgetPhoto(id) {
  cache.delete(id);
  window.dispatchEvent(new CustomEvent('photo-changed', { detail: id }));
}

export function usePhoto(id) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    if (!id) return undefined;
    let alive = true;
    const load = () => loadPhoto(id).then((u) => { if (alive) setUrl(u); });
    load();
    const onChange = (e) => { if (e.detail === id) { cache.delete(id); load(); } };
    window.addEventListener('photo-changed', onChange);
    return () => { alive = false; window.removeEventListener('photo-changed', onChange); };
  }, [id]);
  return url;
}
