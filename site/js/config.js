// The one switch between PeerJS servers. Nothing else in the code decides it.
//   'public' — the free PeerJS cloud (0.peerjs.com). Use this at the booth.
//   'local'  — a `peer` server on localhost:9000/abiah (tests and offline dev).
window.ABIAH_CONFIG = { PEER_SERVER: 'public' };
