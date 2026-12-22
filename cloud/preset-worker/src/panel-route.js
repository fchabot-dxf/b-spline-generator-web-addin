// The ESP Panel cloud link (esp32-lab repo, Palette 0.64+; protocol in esp32-lab panel/SPEC.md, "Cloud link").
// A board keeps an outbound WebSocket here; apps (iPad, phone, PC, from the https live sites) connect to the
// same place; the PanelHub Durable Object passes the panel messages both ways. It works on any network
// where the board reaches the internet (the board calls out: no router change), and on the iPad, which has
// no Web Bluetooth.
//
// Nothing is keyed on a project's name (Fred renames projects while working): a board is its own id and
// secret key, an app is the token its pairing gave. One hub object holds every board (Fred has one or two).
//
//   GET  /panel/board?id=&key=&name=&fw=  WebSocket, a board. The first connection of an id stores its key's
//                                          hash; later ones must bring the same key.
//   POST /panel/pair    {code, app?}       -> {board, name, token}. The code (6 digits) is on the board's
//                                          waiting screen; 10 wrong codes per IP per 10 min -> 429.
//   GET  /panel/app?token=                 WebSocket, an app. Closed at once with 4003 (unknown token: pair
//                                          again) or 4004 (the board is not on the cloud now).
//   GET  /panel/status?token=              -> {online, name, fw}
//
// On the board's socket every line carries the app's number, "@n <json>", both ways. The hub tells the
// board '@n {"t":"_cloud","ev":"open"}' and '... "close"'; the board's '@n {"t":"_close"}' closes app n.
// Lines without "@" are between the hub and the board: the hub sends {"t":"_cloud","ev":"code","code":...}.
// An app is closed with {"t":"_cloud","ev":"closed","code","why"} first (see shut).
// Binary frames (picture parts) go to the board with n as their first byte. The board's '{"t":"_hb"}'
// heartbeat is answered without waking the hub (auto-response), so an idle board costs nothing.

const HUB = 'hub';
// Boards older than this are refused: on 0.64-0.66 the cloud link's TLS left no room for the update check's,
// so a board on the cloud never took a newer version. Refused, it stays off the hub and updates (0.67 lets go
// of the hub for each check).
const BOARD_MIN_FW = [0, 67];
const fwOk = (fw) => { const a = String(fw).split('.').map((n) => parseInt(n, 10) || 0); for (let i = 0; i < BOARD_MIN_FW.length; i++) { if ((a[i] ?? 0) !== BOARD_MIN_FW[i]) return (a[i] ?? 0) > BOARD_MIN_FW[i]; } return true; };
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

// null for every URL outside /panel/, so the other routes fall through unchanged
export async function handlePanel(request, env, url) {
  if (!url.pathname.startsWith('/panel/')) return null;
  if (!env.PANEL_HUB) return json({ error: 'panel hub not bound' }, 503);
  return env.PANEL_HUB.get(env.PANEL_HUB.idFromName(HUB)).fetch(request);
}

// Closing an app: a notice first, then the close. A close the hub starts on a hibernating socket reaches the
// app's side as a close frame, but the connection then lingers (measured 2026-12-21: Python's client stayed
// "closing" for 10 s), so the app closes on the notice itself.
const shut = (ws, code, why) => { try { ws.send(JSON.stringify({ t: '_cloud', ev: 'closed', code, why })); } catch {} try { ws.close(code, why); } catch {} };

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const clean = (s, n) => String(s ?? '').replace(/[^\w .:-]/g, '').slice(0, n);

export class PanelHub {
  constructor(ctx, env) {
    this.ctx = ctx; this.env = env;
    // the board's heartbeat, answered by the runtime: the hub sleeps while nothing else happens
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"_hb"}', '{"t":"_hb"}'));
  }

  async fetch(req) {
    const url = new URL(req.url);
    switch (url.pathname) {
      case '/panel/board': return this.board(req, url);
      case '/panel/app': return this.app(req, url);
      case '/panel/pair': return this.pair(req);
      case '/panel/status': return this.status(url);
      default: return json({ error: 'unknown panel route', routes: ['/panel/board', '/panel/app', '/panel/pair', '/panel/status'] }, 404);
    }
  }

  boardOf(id) { return this.ctx.getWebSockets(`board:${id}`)[0] ?? null; }
  appsOf(id) { return this.ctx.getWebSockets(`app:${id}`); }

  async board(req, url) {
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'a WebSocket is expected' }, 426);
    const id = clean(url.searchParams.get('id'), 40), key = url.searchParams.get('key') ?? '';
    if (!id || key.length < 16) return json({ error: 'id and key (16+ characters) needed' }, 400);
    if (!fwOk(url.searchParams.get('fw') ?? '')) return json({ error: `firmware ${BOARD_MIN_FW.join('.')} or newer needed: update first` }, 426);
    const st = this.ctx.storage;
    const rec = await st.get(`board:${id}`);
    const h = await sha(key);
    if (rec && rec.key !== h) return json({ error: 'wrong key for this board id' }, 403);
    // a fresh pairing code for each connection of the board
    if (rec?.code) await st.delete(`pair:${rec.code}`);
    let code;
    do code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000)); while (await st.get(`pair:${code}`));
    const name = clean(url.searchParams.get('name') || id, 40), fw = clean(url.searchParams.get('fw'), 16);
    await st.put({ [`board:${id}`]: { key: h, name, fw, code, seen: Date.now() }, [`pair:${code}`]: id });
    // the board came back (a restart, a new network): the old connection and its apps start over
    for (const old of this.ctx.getWebSockets(`board:${id}`)) { try { old.close(4000, 'replaced by a new connection of the board'); } catch {} }
    for (const a of this.appsOf(id)) shut(a, 4001, 'the board reconnected');
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, ['board', `board:${id}`]);
    server.serializeAttachment({ role: 'board', id });
    server.send(JSON.stringify({ t: '_cloud', ev: 'code', code }));
    return new Response(null, { status: 101, webSocket: client });
  }

  async app(req, url) {
    if (req.headers.get('Upgrade') !== 'websocket') return json({ error: 'a WebSocket is expected' }, 426);
    const [client, server] = Object.values(new WebSocketPair());
    const refuse = (code, why) => { server.accept(); shut(server, code, why); return new Response(null, { status: 101, webSocket: client }); };
    const tok = await this.ctx.storage.get(`tok:${clean(url.searchParams.get('token'), 64)}`);
    if (!tok) return refuse(4003, 'unknown token: pair again with the code on the board');
    const board = this.boardOf(tok.board);
    if (!board) return refuse(4004, 'the board is not on the cloud');
    const used = new Set(this.appsOf(tok.board).map((w) => w.deserializeAttachment()?.n));
    let n = 1;
    while (used.has(n)) n++;
    if (n > 200) return refuse(4029, 'too many apps on this board');
    this.ctx.acceptWebSocket(server, ['app', `app:${tok.board}`]);
    server.serializeAttachment({ role: 'app', id: tok.board, n });
    board.send(`@${n} {"t":"_cloud","ev":"open"}`);
    return new Response(null, { status: 101, webSocket: client });
  }

  async pair(req) {
    if (req.method !== 'POST') return json({ error: 'POST {code}' }, 405);
    const st = this.ctx.storage, ip = req.headers.get('CF-Connecting-IP') ?? '?', now = Date.now();
    let rl = (await st.get(`rl:${ip}`)) ?? { n: 0, t: now };
    if (now - rl.t > 600000) rl = { n: 0, t: now };
    if (rl.n >= 10) return json({ error: 'too many wrong codes: wait 10 minutes' }, 429);
    const body = await req.json().catch(() => ({}));
    const id = await st.get(`pair:${String(body.code ?? '').replace(/\D/g, '')}`);
    if (!id) { rl.n++; await st.put(`rl:${ip}`, rl); return json({ error: 'wrong code: use the 6 digits on the board' }, 404); }
    const rec = await st.get(`board:${id}`);
    const token = hex(crypto.getRandomValues(new Uint8Array(24)));
    await st.put(`tok:${token}`, { board: id, at: now, app: clean(body.app, 60) });
    return json({ board: id, name: rec?.name ?? id, token });
  }

  async status(url) {
    const tok = await this.ctx.storage.get(`tok:${clean(url.searchParams.get('token'), 64)}`);
    if (!tok) return json({ error: 'unknown token' }, 403);
    const rec = await this.ctx.storage.get(`board:${tok.board}`);
    return json({ online: !!this.boardOf(tok.board), name: rec?.name ?? tok.board, fw: rec?.fw ?? '' });
  }

  async webSocketMessage(ws, msg) {
    const at = ws.deserializeAttachment();
    if (!at) return;
    if (at.role === 'app') {
      const b = this.boardOf(at.id);
      if (!b) { shut(ws, 4004, 'the board left the cloud'); return; }
      if (typeof msg === 'string') b.send(`@${at.n} ${msg}`);
      else { const u = new Uint8Array(msg.byteLength + 1); u[0] = at.n; u.set(new Uint8Array(msg), 1); b.send(u); }
      return;
    }
    // the board: "@n <json>" to app n
    if (typeof msg !== 'string' || msg[0] !== '@') return;
    const sp = msg.indexOf(' ');
    const n = Number(msg.slice(1, sp)), body = msg.slice(sp + 1);
    const a = this.appsOf(at.id).find((w) => w.deserializeAttachment()?.n === n);
    if (!a) return;
    if (body === '{"t":"_close"}') shut(a, 4000, 'closed by the board');
    else a.send(body);
  }

  async webSocketClose(ws, code, reason) { this.gone(ws); try { ws.close(1000, 'bye'); } catch {} }
  async webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const at = ws.deserializeAttachment();
    if (!at) return;
    if (at.role === 'app') { this.boardOf(at.id)?.send(`@${at.n} {"t":"_cloud","ev":"close"}`); return; }
    if (this.ctx.getWebSockets(`board:${at.id}`).some((w) => w !== ws)) return;  // replaced: the new one carries on
    for (const a of this.appsOf(at.id)) shut(a, 4004, 'the board left the cloud');
  }
}
