import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { connectLive } from './connect';

const LiveContext = createContext({ subscribe: () => () => {}, connected: false });

export function LiveProvider({ token, children }) {
  const listeners = useRef(new Set());
  const [connected, setConnected] = useState(false);
  useEffect(() => {
    if (!token) return undefined;
    return connectLive(token, (type, data) => {
      for (const fn of listeners.current) fn(type, data);
    }, setConnected);
  }, [token]);
  const subscribe = useRef((fn) => {
    listeners.current.add(fn);
    return () => listeners.current.delete(fn);
  }).current;
  return <LiveContext.Provider value={{ subscribe, connected }}>{children}</LiveContext.Provider>;
}

export function useLive(handler) {
  const ctx = useContext(LiveContext);
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => ctx.subscribe((type, data) => ref.current(type, data)), [ctx.subscribe]);
  return ctx.connected;
}

/** Reloads on relevant live events, with a slower safety refresh. */
export function useLiveRefresh(load, { types = ['notification', 'booking'], every = 15000 } = {}) {
  const connected = useLive((type) => { if (types.includes(type)) load(); });
  useEffect(() => {
    load();
    const t = setInterval(load, connected ? every : 5000);
    return () => clearInterval(t);
  }, [load, connected, every]);
  return connected;
}
