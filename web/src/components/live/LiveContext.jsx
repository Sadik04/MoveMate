import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { connectLive } from '../../live.js';
import { showDesktopAlert } from '../../push.js';

const LiveContext = createContext({ subscribe: () => () => {}, connected: false });

/** One live connection per login, shared by every screen. */
export function LiveProvider({ token, children }) {
  const listeners = useRef(new Set());
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token) return undefined;
    return connectLive(token, (type, data) => {
      if (type === 'notification') showDesktopAlert(data);
      for (const fn of listeners.current) fn(type, data);
    }, setConnected);
  }, [token]);

  const value = useRef({
    subscribe: (fn) => {
      listeners.current.add(fn);
      return () => listeners.current.delete(fn);
    },
  }).current;

  return <LiveContext.Provider value={{ ...value, connected }}>{children}</LiveContext.Provider>;
}

/** Calls handler(type, data) for every live event while the component is shown. */
export function useLive(handler) {
  const ctx = useContext(LiveContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => ctx.subscribe((type, data) => ref.current(type, data)), [ctx]);
  return ctx.connected;
}

/**
 * Re-runs load() whenever a relevant live event arrives, plus a slow safety
 * refresh (the live stream normally delivers changes in under a second).
 */
export function useLiveRefresh(load, { types = ['notification', 'booking'], every = 15000 } = {}) {
  const connected = useLive((type) => { if (types.includes(type)) load(); });
  useEffect(() => {
    load();
    const t = setInterval(load, connected ? every : 5000);
    return () => clearInterval(t);
  }, [load, connected, every]);
  return connected;
}
