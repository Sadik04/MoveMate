// Live updates from the server (Server-Sent Events over fetch, so the login token
// can be sent in the header). Reconnects by itself if the server restarts.
// Events: notification, booking, tracking, read, ready.

export function connectLive(token, onEvent, onStatus = () => {}) {
  let stopped = false;
  let controller = null;

  async function run() {
    let delay = 1000;
    while (!stopped) {
      try {
        controller = new AbortController();
        const res = await fetch('/api/events', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
        if (!res.ok || !res.body) throw new Error(`events ${res.status}`);
        onStatus(true);
        delay = 1000;
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let cut;
          while ((cut = buffer.indexOf('\n\n')) >= 0) {
            const chunk = buffer.slice(0, cut);
            buffer = buffer.slice(cut + 2);
            const type = /^event: (.+)$/m.exec(chunk)?.[1];
            const data = /^data: (.+)$/m.exec(chunk)?.[1];
            if (type && data) {
              try { onEvent(type, JSON.parse(data)); } catch { /* ignore a bad event */ }
            }
          }
        }
      } catch {
        // network error or server restart: try again below
      }
      onStatus(false);
      if (stopped) break;
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 15000);
    }
  }

  run();
  return () => {
    stopped = true;
    controller?.abort();
  };
}
