// Live updates (Server-Sent Events) using React Native's built-in XMLHttpRequest,
// which hands over the response bit by bit. No extra package needed.
import { API_URL } from '../config';

const MAX_BUFFER = 300000; // reconnect now and then so the response text never grows too big

export function connectLive(token, onEvent, onStatus = () => {}) {
  let stopped = false;
  let xhr = null;
  let retry = null;
  let delay = 1000;

  function open() {
    if (stopped) return;
    let seen = 0;
    let buffer = '';
    xhr = new XMLHttpRequest();
    xhr.open('GET', `${API_URL}/api/events`);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Accept', 'text/event-stream');
    xhr.setRequestHeader('Cache-Control', 'no-cache');
    xhr.onreadystatechange = () => {
      if (xhr.readyState >= 3 && xhr.status === 200) {
        const text = xhr.responseText || '';
        if (text.length > seen) {
          onStatus(true);
          delay = 1000;
          buffer += text.slice(seen);
          seen = text.length;
          let cut;
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const chunk = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            const type = /^event: (.+)$/m.exec(chunk)?.[1];
            const data = /^data: (.+)$/m.exec(chunk)?.[1];
            if (type && data) {
              try { onEvent(type, JSON.parse(data)); } catch { /* ignore */ }
            }
          }
          if (seen > MAX_BUFFER) xhr.abort();
        }
      }
      if (xhr.readyState === 4) reconnect();
    };
    xhr.onerror = reconnect;
    xhr.onabort = reconnect;
    xhr.send();
  }

  function reconnect() {
    onStatus(false);
    if (stopped || retry) return;
    retry = setTimeout(() => { retry = null; open(); }, delay);
    delay = Math.min(delay * 2, 15000);
  }

  open();
  return () => {
    stopped = true;
    clearTimeout(retry);
    if (xhr) { xhr.onreadystatechange = null; xhr.onabort = null; xhr.onerror = null; xhr.abort(); }
  };
}
