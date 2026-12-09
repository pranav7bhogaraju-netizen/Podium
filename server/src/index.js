/* Podium ranked server: a Cloudflare Worker with one Durable Object ("the hall").

   What it does
   - Keeps each ranked player's rating, separately for webcam and mouse.
   - Pairs players who are waiting, by input type and closest rating. The
     acceptable rating gap starts at 100 and widens the longer you wait.
   - Relays the duel between the two players (baton positions, beats, scores).
   - Referees the result. Each player's app re-scores the OTHER player from
     the baton positions it received. If a player's claimed score is more than
     6 points away from that independent re-score, the match is disputed and
     unrated, so faking a score can neither win rating nor take it from others.
   - Updates ratings (Elo) and keeps a top-50 leaderboard per input type.

   What it stores, per player: a random ID (a hash of a secret token that only
   their browser knows), the conductor name they chose, ratings and win/loss
   counts, and when they last played. No camera data, emails or IP addresses.

   Endpoints
     GET /api/health                 -> { ok: true }
     GET /api/me?token=...           -> { name, ratings }
     GET /api/top?input=camera|mouse -> { players: [{ name, rating, games }] }
     GET /ws?token=...  (WebSocket)  -> matchmaking + duel, JSON messages */
import { DurableObject } from 'cloudflare:workers';

const PIECES = ['mozart', 'minuet', 'ode', 'greensleeves', 'canon', 'largo'];
const INPUTS = ['camera', 'mouse'];
const START = 1000;
const TOLERANCE = 6;            // points a claimed score may differ from the opponent's re-score
const RELAY = new Set(['fb', 'b', 'live', 'done']);
const MAX_MSG = 16 * 1024;

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { 'Content-Type': 'application/json', ...cors } });
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const cleanName = (s) => String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 24) || 'Conductor';
const validToken = (t) => typeof t === 'string' && /^[0-9a-f]{64}$/.test(t);
async function pidOf(token) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)));
  return [...h.slice(0, 12)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { headers: cors });
    if (url.pathname === '/api/health') return json({ ok: true });
    if (!['/api/me', '/api/top', '/ws'].includes(url.pathname)) return json({ error: 'not found' }, 404);
    const hall = env.HALL.get(env.HALL.idFromName('hall'));
    return hall.fetch(request);
  },
};

export class Hall extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new Map(); // ws -> { n, since } (in memory only; resets on hibernation, which is fine)
  }

  // ---------------------------------------------------------------- HTTP
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/top') {
      const input = INPUTS.includes(url.searchParams.get('input')) ? url.searchParams.get('input') : 'camera';
      const top = (await this.ctx.storage.get('top:' + input)) || [];
      return json({ input, players: top.slice(0, 20).map((p) => ({ name: p.name, rating: p.r, games: p.g })) });
    }
    const token = url.searchParams.get('token');
    if (!validToken(token)) return json({ error: 'bad token' }, 400);
    const pid = await pidOf(token);
    if (url.pathname === '/api/me') {
      const p = await this.player(pid, false);
      return json({ name: p ? p.name : null, ratings: this.publicRatings(p) });
    }
    if (request.headers.get('Upgrade') !== 'websocket') return json({ error: 'expected a WebSocket' }, 426);
    for (const old of this.ctx.getWebSockets(pid)) { try { old.close(4000, 'Opened in another tab'); } catch (e) { /* gone */ } }
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1], [pid]);
    pair[1].serializeAttachment({ pid, state: 'idle' });
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---------------------------------------------------------------- players
  async player(pid, create = true) {
    let p = await this.ctx.storage.get('p:' + pid);
    if (!p && create) {
      p = { name: 'Conductor', r: {}, created: Date.now() };
      for (const i of INPUTS) p.r[i] = { r: START, g: 0, w: 0, l: 0, d: 0 };
    }
    return p || null;
  }
  publicRatings(p) {
    const out = {};
    for (const i of INPUTS) { const x = p && p.r[i] ? p.r[i] : { r: START, g: 0, w: 0, l: 0, d: 0 }; out[i] = { rating: x.r, games: x.g, won: x.w, lost: x.l, drawn: x.d }; }
    return out;
  }
  async updateTop(input, pid, p) {
    const key = 'top:' + input;
    const top = ((await this.ctx.storage.get(key)) || []).filter((x) => x.pid !== pid);
    top.push({ pid, name: p.name, r: p.r[input].r, g: p.r[input].g });
    top.sort((a, b) => b.r - a.r);
    await this.ctx.storage.put(key, top.slice(0, 50));
  }

  // ---------------------------------------------------------------- sockets
  send(ws, obj) { try { ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj)); } catch (e) { /* closed */ } }
  socketOf(pid) { return this.ctx.getWebSockets(pid)[0] || null; }
  att(ws) { return ws.deserializeAttachment() || {}; }
  setAtt(ws, a) { ws.serializeAttachment(a); }

  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > MAX_MSG) return;
    const now = Date.now();
    const r = this.rate.get(ws) || { n: 0, since: now };
    if (now - r.since > 1000) { r.n = 0; r.since = now; }
    if (++r.n > 60) { ws.close(1008, 'Too many messages'); return; }
    this.rate.set(ws, r);
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    const a = this.att(ws);

    if (RELAY.has(m.t)) { // the hot path: pass duel traffic to the opponent untouched
      if (a.state === 'match') { const o = this.socketOf(a.opp); if (o) this.send(o, raw); }
      return;
    }
    switch (m.t) {
      case 'queue': return this.queue(ws, a, m);
      case 'unqueue': if (a.state === 'queued') { a.state = 'idle'; this.setAtt(ws, a); this.send(ws, { t: 'unqueued' }); } return;
      case 'ping': this.send(ws, { t: 'pong' }); if (a.state === 'queued') { if (!a.lonely && now - a.since > 60000) { a.lonely = true; this.setAtt(ws, a); this.send(ws, { t: 'lonely' }); } await this.tryMatch(a.input); } return;
      case 'ready': return this.ready(ws, a, m);
      case 'result': return this.result(ws, a, m);
      case 'leave': return this.leave(ws, a);
    }
  }

  async webSocketClose(ws) { this.rate.delete(ws); await this.leave(ws, this.att(ws), true); }
  async webSocketError(ws) { this.rate.delete(ws); await this.leave(ws, this.att(ws), true); }

  // ---------------------------------------------------------------- matchmaking
  async queue(ws, a, m) {
    if (a.state === 'match') return;
    const input = INPUTS.includes(m.input) ? m.input : null;
    if (!input) return this.send(ws, { t: 'error', error: 'bad input' });
    const p = await this.player(a.pid);
    p.name = cleanName(m.name); p.last = Date.now();
    await this.ctx.storage.put('p:' + a.pid, p);
    Object.assign(a, { state: 'queued', input, hand: m.hand === 'left' ? 'left' : 'right', rating: p.r[input].r, name: p.name, since: Date.now(), lonely: false });
    this.setAtt(ws, a);
    this.send(ws, { t: 'queued', input, rating: p.r[input].r, waiting: this.waiting(input) });
    await this.tryMatch(input);
  }
  waiting(input) { return this.ctx.getWebSockets().filter((w) => { const a = this.att(w); return a.state === 'queued' && a.input === input; }).length; }
  window(a, now) { return Math.min(500, 100 + 10 * Math.floor((now - a.since) / 1000)); }

  async tryMatch(input) {
    const now = Date.now();
    const q = this.ctx.getWebSockets().map((ws) => ({ ws, a: this.att(ws) })).filter((x) => x.a.state === 'queued' && x.a.input === input).sort((x, y) => x.a.since - y.a.since);
    const used = new Set();
    for (const x of q) {
      if (used.has(x.a.pid)) continue;
      let best = null;
      for (const y of q) {
        if (y === x || used.has(y.a.pid) || y.a.pid === x.a.pid) continue;
        const gap = Math.abs(x.a.rating - y.a.rating);
        if (gap <= this.window(x.a, now) && gap <= this.window(y.a, now) && (!best || gap < best.gap)) best = { y, gap };
      }
      if (best) { used.add(x.a.pid); used.add(best.y.a.pid); await this.createMatch(x, best.y, input); }
    }
  }

  async createMatch(x, y, input) {
    const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
    const piece = PIECES[Math.floor(Math.random() * PIECES.length)];
    const side = (s) => ({ pid: s.a.pid, name: s.a.name, rating: s.a.rating, hand: s.a.hand });
    const match = { id, input, piece, phase: 'setup', created: Date.now(), p: { host: side(x), guest: side(y) }, ready: {}, results: {}, gone: {} };
    await this.ctx.storage.put('m:' + id, match);
    for (const [s, role, o] of [[x, 'host', y], [y, 'guest', x]]) {
      Object.assign(s.a, { state: 'match', match: id, role, opp: o.a.pid });
      this.setAtt(s.ws, s.a);
      this.send(s.ws, { t: 'matched', id, piece, input, role, you: { rating: s.a.rating }, opp: { name: o.a.name, rating: o.a.rating, hand: o.a.hand, input } });
    }
    await this.ensureAlarm();
  }

  // ---------------------------------------------------------------- the duel
  async ready(ws, a, m) {
    if (a.state !== 'match') return;
    const match = await this.ctx.storage.get('m:' + a.match);
    if (!match || match.phase !== 'setup') return;
    match.ready[a.role] = { lat: clamp(+m.lat || 0, 0, 250), out: clamp(+m.out || 0, 0, 0.5), hand: m.hand === 'left' ? 'left' : 'right' };
    const o = this.socketOf(a.opp);
    if (o) this.send(o, { t: 'ready', input: match.input, rating: match.p[a.role].rating, ...match.ready[a.role] });
    if (match.ready.host && match.ready.guest) {
      match.phase = 'playing'; match.started = Date.now();
      for (const role of ['host', 'guest']) { const w = this.socketOf(match.p[role].pid); if (w) this.send(w, { t: 'go' }); }
    }
    await this.ctx.storage.put('m:' + match.id, match);
  }

  async result(ws, a, m) {
    if (a.state !== 'match') return;
    const match = await this.ctx.storage.get('m:' + a.match);
    if (!match || match.phase !== 'playing' || match.results[a.role]) return;
    const num = (v) => (v == null || !isFinite(+v) ? null : clamp(Math.round(+v), 0, 100));
    match.results[a.role] = { me: num(m.me), opp: num(m.opp), forfeit: !!m.forfeit, at: Date.now() };
    await this.ctx.storage.put('m:' + match.id, match);
    const other = a.role === 'host' ? 'guest' : 'host';
    if (match.results[other] || match.gone[other]) await this.referee(match);
    else await this.ensureAlarm();
  }

  async leave(ws, a, closed = false) {
    if (a.state === 'queued' || a.state === 'idle') { a.state = 'idle'; if (!closed) this.setAtt(ws, a); return; }
    if (a.state !== 'match') return;
    const match = await this.ctx.storage.get('m:' + a.match);
    if (!closed) { a.state = 'idle'; this.setAtt(ws, a); }
    if (!match || match.phase === 'final') return;
    const o = this.socketOf(a.opp);
    if (match.phase === 'setup') { // nobody had started: call it off, no rating change
      match.phase = 'final';
      await this.ctx.storage.delete('m:' + match.id);
      if (o) { const oa = this.att(o); oa.state = 'idle'; this.setAtt(o, oa); this.send(o, { t: 'cancelled' }); }
      return;
    }
    match.gone[a.role] = true;
    await this.ctx.storage.put('m:' + match.id, match);
    if (o) this.send(o, { t: 'oppleft' });
    const other = a.role === 'host' ? 'guest' : 'host';
    if (match.results[other] || match.gone[other]) await this.referee(match);
  }

  // Decide the result and update ratings. Each app re-scores its opponent from
  // the relayed baton data. If a claimed score and that re-score disagree by
  // more than TOLERANCE, we cannot tell who is lying (an inflated claim, or a
  // deflated re-score), so the match is "disputed" and nobody's rating moves.
  async referee(match) {
    if (match.phase === 'final') return;
    match.phase = 'final';
    const roles = ['host', 'guest'];
    const out = {};
    for (const role of roles) {
      const other = role === 'host' ? 'guest' : 'host';
      const mine = match.results[role], theirs = match.results[other];
      const forfeit = !mine || mine.forfeit || mine.me == null;
      const score = forfeit ? 0 : mine.me;
      const check = theirs && !theirs.forfeit ? theirs.opp : null;
      const flagged = !forfeit && check != null && Math.abs(score - check) > TOLERANCE;
      out[role] = { score, check, flagged, forfeit };
    }
    let hostResult = out.host.score > out.guest.score ? 1 : out.host.score < out.guest.score ? 0 : 0.5;
    if (out.host.forfeit && !out.guest.forfeit) hostResult = 0;
    if (out.guest.forfeit && !out.host.forfeit) hostResult = 1;
    const disputed = out.host.flagged || out.guest.flagged;
    const bothForfeit = out.host.forfeit && out.guest.forfeit;
    const rated = !bothForfeit && !disputed;

    const ph = await this.player(match.p.host.pid), pg = await this.player(match.p.guest.pid);
    const R = { host: ph.r[match.input], guest: pg.r[match.input] };
    const before = { host: R.host.r, guest: R.guest.r };
    if (rated) {
      const E = 1 / (1 + Math.pow(10, (R.guest.r - R.host.r) / 400));
      const dh = Math.round((R.host.g < 10 ? 40 : 24) * (hostResult - E));
      const dg = Math.round((R.guest.g < 10 ? 40 : 24) * ((1 - hostResult) - (1 - E)));
      R.host.r = Math.max(100, R.host.r + dh); R.guest.r = Math.max(100, R.guest.r + dg);
      for (const [x, res] of [[R.host, hostResult], [R.guest, 1 - hostResult]]) { x.g++; if (res === 1) x.w++; else if (res === 0) x.l++; else x.d++; }
      ph.last = pg.last = Date.now();
      await this.ctx.storage.put({ ['p:' + match.p.host.pid]: ph, ['p:' + match.p.guest.pid]: pg });
      await this.updateTop(match.input, match.p.host.pid, ph);
      await this.updateTop(match.input, match.p.guest.pid, pg);
    }
    await this.ctx.storage.delete('m:' + match.id);
    for (const role of roles) {
      const other = role === 'host' ? 'guest' : 'host';
      const ws = this.socketOf(match.p[role].pid);
      if (!ws) continue;
      const a = this.att(ws);
      if (a.match === match.id) { a.state = 'idle'; delete a.match; this.setAtt(ws, a); }
      const res = role === 'host' ? hostResult : 1 - hostResult;
      this.send(ws, {
        t: 'final', id: match.id, outcome: bothForfeit ? null : res, rated, disputed,
        you: { ...out[role], before: before[role], after: R[role].r },
        opp: { ...out[other], before: before[other], after: R[other].r },
      });
    }
  }

  // ---------------------------------------------------------------- housekeeping
  async ensureAlarm() { if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 15000); }
  async alarm() {
    const now = Date.now();
    const matches = await this.ctx.storage.list({ prefix: 'm:' });
    let pending = false;
    for (const match of matches.values()) {
      // A finished result means the other player should be done within a minute
      // (same piece, same start). A walk-out gives the other player the full time.
      const finished = Object.values(match.results).filter((r) => !r.forfeit).map((r) => r.at);
      const firstResult = Math.min(...finished, Infinity);
      if (match.phase === 'setup' && now - match.created > 3 * 60000) { // never started
        await this.ctx.storage.delete('m:' + match.id);
        for (const role of ['host', 'guest']) { const ws = this.socketOf(match.p[role].pid); if (ws) { const a = this.att(ws); if (a.match === match.id) { a.state = 'idle'; this.setAtt(ws, a); } this.send(ws, { t: 'cancelled' }); } }
      } else if (match.phase === 'playing' && (now - firstResult > 60000 || now - match.started > 12 * 60000)) {
        await this.referee(match); // the missing player forfeits
      } else pending = true;
    }
    if (pending) await this.ctx.storage.setAlarm(now + 15000);
  }
}
