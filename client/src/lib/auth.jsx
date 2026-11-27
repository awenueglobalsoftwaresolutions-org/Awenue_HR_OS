import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, setUnauthorizedHandler, tokenStore } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(!!tokenStore.get());

  const clear = useCallback(() => { tokenStore.clear(); setUser(null); }, []);

  useEffect(() => {
    setUnauthorizedHandler(clear);
    if (!tokenStore.get()) return;
    api('/auth/me').then((d) => setUser(d.user)).catch(clear).finally(() => setLoading(false));
  }, [clear]);

  const login = async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    tokenStore.set(data.token);
    setUser(data.user);
  };

  const logout = async () => {
    try { await api('/auth/logout', { method: 'POST' }); } catch { /* token may already be invalid */ }
    clear();
  };

  const can = useCallback((perm) => !!user?.permissions.includes(perm), [user]);
  const value = useMemo(() => ({ user, loading, login, logout, can }), [user, loading, logout, can]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
