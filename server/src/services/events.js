// Real-time updates (PB-12, PB-10, PB-11) with Server-Sent Events.
// Each logged-in app keeps one open GET /api/events connection; the server
// writes a small event the moment something changes, so screens refresh in
// well under the 3 s (status) and 5 s (notification) targets. No extra package needed.

const HEARTBEAT_MS = 25000;
const streams = new Map(); // userId -> Set of open responses

function open(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  // 2 KB of padding makes some proxies and mobile networks deliver the first event at once.
  res.write(`:${' '.repeat(2048)}\nretry: 3000\n\n`);
  send(res, 'ready', { at: new Date().toISOString() });

  const userId = req.user.id;
  if (!streams.has(userId)) streams.set(userId, new Set());
  streams.get(userId).add(res);

  const beat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  beat.unref(); // never keeps the server process alive on its own
  res.on('close', () => {
    clearInterval(beat);
    const set = streams.get(userId);
    if (set) {
      set.delete(res);
      if (set.size === 0) streams.delete(userId);
    }
  });
}

function send(res, type, data) {
  res.write(`event: ${type}\ndata: ${JSON.stringify(data)}\n\n`);
}

/** Sends an event to every open app of these users. */
function publish(userIds, type, data) {
  for (const id of new Set(userIds.filter(Boolean))) {
    for (const res of streams.get(id) || []) send(res, type, data);
  }
}

const connectedUsers = () => streams.size;

/** Closes a user's live connections (e.g. when an admin suspends the account). */
function disconnect(userId) {
  for (const res of streams.get(userId) || []) res.end();
  streams.delete(userId);
}

module.exports = { open, publish, connectedUsers, disconnect };
