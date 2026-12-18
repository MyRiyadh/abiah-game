// PeerJS plumbing. The host laptop owns a fixed peer id; phones connect to it.
// Which signalling server is used is decided only by ABIAH_CONFIG.PEER_SERVER.
import { HOST_ID } from './common.js';

const SERVERS = {
  // PeerJS defaults: 0.peerjs.com over TLS, with its public STUN/TURN servers.
  public: {},
  // `npx peer --port 9000 --path /abiah` (the tests start one).
  local: { host: 'localhost', port: 9000, path: '/abiah', secure: false, config: { iceServers: [] } },
};
export const serverMode = () => (window.ABIAH_CONFIG && window.ABIAH_CONFIG.PEER_SERVER) === 'local' ? 'local' : 'public';
const options = () => ({ debug: 1, ...SERVERS[serverMode()] });

export const hostIdFor = (n) => (n <= 1 ? HOST_ID : `${HOST_ID}-${n}`);
const RETRYABLE = new Set(['network', 'server-error', 'socket-error', 'socket-closed', 'disconnected']);
const backoff = (n) => Math.min(15000, 800 * 2 ** n);

/**
 * Host side. Registers HOST_ID; if it's taken, waits once (a reloaded tab's old
 * socket can hold it for a moment), then tries -2, -3, ... Reconnects forever.
 */
export function startHost({ onStatus, onConnection }) {
  let peer = null, n = 1, triedBaseTwice = false, fails = 0, timer = 0;

  function open() {
    clearTimeout(timer);
    const id = hostIdFor(n);
    onStatus('connecting', id);
    const p = (peer = new window.Peer(id, options()));
    p.on('open', (got) => { fails = 0; onStatus('open', got); });
    p.on('connection', (c) => onConnection(c));
    p.on('disconnected', () => {
      if (p !== peer || p.destroyed) return;
      onStatus('offline', id);
      retry(p);
    });
    p.on('close', () => { if (p === peer) { onStatus('offline', id); retry(p); } });
    p.on('error', (e) => {
      if (p !== peer) return;
      if (e.type === 'unavailable-id') {
        p.destroy();
        if (n === 1 && !triedBaseTwice) { triedBaseTwice = true; timer = setTimeout(open, 2500); }
        else { n += 1; open(); }
        return;
      }
      if (e.type === 'peer-unavailable') return;
      onStatus('offline', id, e.type);
      if (RETRYABLE.has(e.type) || p.disconnected) retry(p);
    });
  }
  function retry(p) {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (p !== peer) return;
      if (p.destroyed) open();
      else if (p.disconnected) { onStatus('connecting', p.id || hostIdFor(n)); try { p.reconnect(); } catch { p.destroy(); open(); } }
    }, backoff(fails++));
  }
  addEventListener('online', () => { if (peer && (peer.disconnected || peer.destroyed)) { fails = 0; retry(peer); } });
  open();
  return { get id() { return hostIdFor(n); } };
}

/**
 * Phone side. Connects to the host (trying -2.. -5 if the plain id isn't
 * there), sends a ping every 4 s, and reconnects if the host goes quiet.
 */
export function startClient({ hostId, onStatus, onOpen, onData }) {
  const ids = [...new Set([hostId || HOST_ID, HOST_ID, hostIdFor(2), hostIdFor(3), hostIdFor(4), hostIdFor(5)])];
  let k = 0, peer = null, conn = null, lastRx = 0, fails = 0, timer = 0, connecting = false;
  const outbox = [];

  function newPeer() {
    const p = (peer = new window.Peer(options()));
    p.on('open', () => connect());
    p.on('disconnected', () => { if (p === peer && !p.destroyed) later(() => { try { p.reconnect(); } catch { fresh(); } }); });
    p.on('close', () => { if (p === peer) later(fresh); });
    p.on('error', (e) => {
      if (p !== peer) return;
      connecting = false;
      if (e.type === 'peer-unavailable') { k = (k + 1) % ids.length; onStatus('connecting'); later(connect); return; }
      onStatus('offline');
      if (p.destroyed) later(fresh);
      else if (p.disconnected) later(() => { try { p.reconnect(); } catch { fresh(); } });
      else later(connect);
    });
  }
  function fresh() { try { peer && peer.destroy(); } catch { /* already gone */ } conn = null; newPeer(); }
  function later(fn) { clearTimeout(timer); timer = setTimeout(() => { timer = 0; fn(); }, backoff(fails++)); }

  function connect() {
    if (!peer || peer.destroyed) return fresh();
    if (peer.disconnected) { try { peer.reconnect(); } catch { fresh(); } return; }
    if (!peer.open) return; // the peer's 'open' event calls connect()
    try { conn && conn.close(); } catch { /* ignore */ }
    connecting = true;
    onStatus('connecting');
    const c = (conn = peer.connect(ids[k], { reliable: true, serialization: 'json' }));
    const giveUp = setTimeout(() => { if (c === conn && !c.open) { connecting = false; k = (k + 1) % ids.length; later(connect); } }, 9000);
    c.on('open', () => {
      clearTimeout(giveUp);
      if (c !== conn) return;
      connecting = false; fails = 0; lastRx = Date.now();
      onStatus('open', ids[k]);
      onOpen && onOpen(ids[k]);
      while (outbox.length) c.send(outbox.shift());
    });
    c.on('data', (m) => { if (c === conn) { lastRx = Date.now(); onData(m); } });
    c.on('close', () => { if (c === conn) { onStatus('offline'); later(connect); } });
    c.on('error', () => { if (c === conn) { onStatus('offline'); later(connect); } });
  }

  // Heartbeat + watchdog: data-channel "close" isn't reliable on phones.
  setInterval(() => {
    if (conn && conn.open) {
      try { conn.send({ t: 'ping' }); } catch { /* handled below */ }
      if (Date.now() - lastRx > 12000) { onStatus('offline'); try { conn.close(); } catch { /* ignore */ } conn = null; fails = 0; connect(); }
    } else if (!connecting && peer && peer.open && !timer) {
      connect();
    }
  }, 4000);
  const kick = () => { if (!(conn && conn.open)) { fails = 0; clearTimeout(timer); timer = 0; connect(); } };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') kick(); });
  addEventListener('online', kick);
  addEventListener('pagehide', () => { try { peer && peer.destroy(); } catch { /* ignore */ } });

  newPeer();
  return {
    /** Send now if connected; `queue: true` keeps it for the next connection. */
    send(msg, { queue = false } = {}) {
      if (conn && conn.open) { try { conn.send(msg); return true; } catch { /* fall through */ } }
      if (queue) outbox.push(msg);
      return false;
    },
    get open() { return !!(conn && conn.open); },
  };
}
