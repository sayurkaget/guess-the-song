import { DurableObject } from 'cloudflare:workers';

const ROUND_MS = 18000;
const REVEAL_MS = 5500;
const MAX_PLAYERS = 20;
const MAX_GUESSES = 4;

function cleanTitle(raw) {
  let out = String(raw || '').toLowerCase();
  if (/[^\x00-\x7f]/.test(out)) out = out.normalize('NFD').replace(/\p{M}/gu, '');
  out = out
    .replace(/[([]\s*[^)\]]*\b(?:feat\.?|ft\.?|featuring|with|from|remaster(?:ed)?|radio edit|single version|album version|bonus track|deluxe|explicit|clean|version|edit|mono|stereo)\b[^)\]]*[)\]]/gi, ' ')
    .replace(/\s+[-–—]\s+.*?\b(?:remaster(?:ed)?|radio edit|single version|album version|from|version|mono|stereo)\b.*$/i, ' ')
    .replace(/['’ʼ`´]/g, '')
    .replace(/\$/g, 's')
    .replace(/&/g, ' and ')
    .replace(/\b(?:feat|ft|featuring|with|and|the)\b/g, ' ')
    .replace(/[^\p{L}\p{N} ]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

function titlesMatch(guessTitle, targetTitle) {
  const a = cleanTitle(guessTitle);
  const b = cleanTitle(targetTitle);
  if (!a || !b) return false;
  if (a === b) return true;
  const stripParens = (s) => cleanTitle(String(s || '').replace(/\(.*?\)|\[.*?\]/g, ' '));
  const ap = stripParens(guessTitle);
  const bp = stripParens(targetTitle);
  return Boolean(ap && bp && ap === bp);
}

function sanitizeName(raw) {
  const s = String(raw || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 20);
  return s || 'Player';
}

export class PartyRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      this.ctx.storage.sql.exec(`
        CREATE TABLE IF NOT EXISTS room_kv (
          k TEXT PRIMARY KEY,
          v TEXT NOT NULL
        );
      `);
      this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    });
  }

  readState() {
    const rows = this.ctx.storage.sql.exec("SELECT v FROM room_kv WHERE k = 'state'").toArray();
    if (!rows.length) {
      return {
        code: '',
        phase: 'lobby',
        hostPid: '',
        packLabel: 'All Hits',
        roundsWanted: 5,
        roundIdx: 0,
        roundStartedAt: 0,
        roundEndsAt: 0,
        revealEndsAt: 0,
        players: {},
        tracks: [],
        roundResults: {}
      };
    }
    try {
      return JSON.parse(rows[0].v);
    } catch {
      return {
        code: '',
        phase: 'lobby',
        hostPid: '',
        packLabel: 'All Hits',
        roundsWanted: 5,
        roundIdx: 0,
        roundStartedAt: 0,
        roundEndsAt: 0,
        revealEndsAt: 0,
        players: {},
        tracks: [],
        roundResults: {}
      };
    }
  }

  writeState(state) {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO room_kv (k, v) VALUES ('state', ?)",
      JSON.stringify(state)
    );
  }

  connectedPids() {
    const set = new Set();
    for (const ws of this.ctx.getWebSockets()) {
      const att = ws.deserializeAttachment();
      if (att && att.pid) set.add(att.pid);
    }
    return set;
  }

  ensureHost(state) {
    const online = this.connectedPids();
    if (state.hostPid && online.has(state.hostPid)) return;
    const firstOnline = Object.keys(state.players).find((pid) => online.has(pid));
    if (firstOnline) state.hostPid = firstOnline;
  }

  publicSnapshot(state) {
    const online = this.connectedPids();
    const curTrack = state.tracks[state.roundIdx] || null;
    const showAnswer = state.phase === 'reveal' || state.phase === 'finished';
    const playerList = Object.values(state.players)
      .map((p) => {
        const rr = (state.roundResults && state.roundResults[p.pid]) || null;
        return {
          pid: p.pid,
          name: p.name,
          score: p.score || 0,
          online: online.has(p.pid),
          isHost: p.pid === state.hostPid,
          solved: Boolean(rr && rr.solved),
          roundPts: rr ? (rr.pts || 0) : 0,
          tries: rr ? (rr.tries || 0) : 0,
          solveOrder: rr ? (rr.order || 0) : 0
        };
      })
      .sort((a, b) => (b.score - a.score) || ((a.solveOrder || 99) - (b.solveOrder || 99)) || a.name.localeCompare(b.name));

    return {
      type: 'state',
      serverNow: Date.now(),
      code: state.code,
      phase: state.phase,
      hostPid: state.hostPid,
      packLabel: state.packLabel || 'All Hits',
      roundsWanted: state.roundsWanted || 5,
      roundIdx: state.roundIdx,
      totalRounds: state.tracks.length || state.roundsWanted || 5,
      roundStartedAt: state.roundStartedAt || 0,
      roundEndsAt: state.roundEndsAt || 0,
      revealEndsAt: state.revealEndsAt || 0,
      previewUrl: curTrack ? curTrack.previewUrl : '',
      answer: (showAnswer && curTrack)
        ? { title: curTrack.title, artist: curTrack.artist, art: curTrack.art || '', year: curTrack.year || '' }
        : null,
      history: state.phase === 'finished'
        ? state.tracks.map((t) => ({ title: t.title, artist: t.artist, art: t.art || '', year: t.year || '' }))
        : undefined,
      players: playerList
    };
  }

  broadcast(payload) {
    const msg = typeof payload === 'string' ? payload : JSON.stringify(payload);
    for (const ws of this.ctx.getWebSockets()) {
      try { ws.send(msg); } catch {}
    }
  }

  broadcastState(state) {
    this.broadcast(this.publicSnapshot(state));
  }

  async startRound(state, idx) {
    const now = Date.now();
    state.phase = 'playing';
    state.roundIdx = idx;
    state.roundStartedAt = now;
    state.roundEndsAt = now + ROUND_MS;
    state.revealEndsAt = 0;
    state.roundResults = {};
    this.writeState(state);
    await this.ctx.storage.setAlarm(state.roundEndsAt);
    this.broadcastState(state);
  }

  async revealRound(state) {
    const now = Date.now();
    state.phase = 'reveal';
    state.revealEndsAt = now + REVEAL_MS;
    this.writeState(state);
    await this.ctx.storage.setAlarm(state.revealEndsAt);
    this.broadcastState(state);
  }

  async finishGame(state) {
    state.phase = 'finished';
    state.roundEndsAt = 0;
    state.revealEndsAt = 0;
    this.writeState(state);
    await this.ctx.storage.deleteAlarm();
    this.broadcastState(state);
  }

  async fetch(request) {
    const url = new URL(request.url);
    const code = (url.searchParams.get('code') || url.pathname.split('/').filter(Boolean).pop() || 'ROOM')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6) || 'ROOM';

    if (request.headers.get('Upgrade') !== 'websocket') {
      const st = this.readState();
      st.code = st.code || code;
      return Response.json({
        ok: true,
        code: st.code,
        phase: st.phase,
        playerCount: this.connectedPids().size,
        packLabel: st.packLabel
      });
    }

    const pid = String(url.searchParams.get('pid') || crypto.randomUUID()).slice(0, 40);
    const name = sanitizeName(url.searchParams.get('name'));

    const state = this.readState();
    state.code = code;
    const online = this.connectedPids();
    if (!state.players[pid] && online.size >= MAX_PLAYERS) {
      return new Response('Room full', { status: 429 });
    }

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    // Deduplicate prior sockets for the same pid
    for (const oldWs of this.ctx.getWebSockets()) {
      const att = oldWs.deserializeAttachment();
      if (att && att.pid === pid) {
        try { oldWs.close(1000, 'Reconnected'); } catch {}
      }
    }

    this.ctx.acceptWebSocket(server, [pid]);
    server.serializeAttachment({ pid, name });

    if (!state.players[pid]) {
      state.players[pid] = { pid, name, score: 0, joinedAt: Date.now() };
    } else {
      state.players[pid].name = name;
    }
    if (!state.hostPid || !this.connectedPids().has(state.hostPid)) {
      state.hostPid = pid;
    }
    this.writeState(state);

    try {
      server.send(JSON.stringify({ type: 'welcome', pid, code }));
    } catch {}
    this.broadcastState(state);

    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, rawMessage) {
    let msg;
    try { msg = JSON.parse(typeof rawMessage === 'string' ? rawMessage : new TextDecoder().decode(rawMessage)); }
    catch { return; }
    if (!msg || typeof msg !== 'object') return;

    const att = ws.deserializeAttachment();
    if (!att || !att.pid) return;
    const pid = att.pid;
    const state = this.readState();
    this.ensureHost(state);

    if (msg.type === 'rename') {
      const nm = sanitizeName(msg.name);
      if (state.players[pid]) state.players[pid].name = nm;
      ws.serializeAttachment({ pid, name: nm });
      this.writeState(state);
      this.broadcastState(state);
      return;
    }

    if (msg.type === 'config' && pid === state.hostPid && state.phase === 'lobby') {
      if (msg.packLabel) state.packLabel = String(msg.packLabel).slice(0, 48);
      if (msg.roundsWanted === 5 || msg.roundsWanted === 10) state.roundsWanted = msg.roundsWanted;
      this.writeState(state);
      this.broadcastState(state);
      return;
    }

    if (msg.type === 'react') {
      const emoji = ['🔥', '🎵', '👏', '⚡', '😂'].includes(msg.emoji) ? msg.emoji : '🎵';
      const pName = (state.players[pid] && state.players[pid].name) || 'Player';
      this.broadcast({ type: 'react', pid, name: pName, emoji });
      return;
    }

    if (msg.type === 'start' && pid === state.hostPid && (state.phase === 'lobby' || state.phase === 'finished')) {
      const rawTracks = Array.isArray(msg.tracks) ? msg.tracks : [];
      const cleanTracks = rawTracks
        .filter((t) => t && typeof t.previewUrl === 'string' && /^https:\/\//.test(t.previewUrl) && t.title && t.artist)
        .slice(0, 12)
        .map((t) => ({
          title: String(t.title).slice(0, 120),
          artist: String(t.artist).slice(0, 100),
          previewUrl: String(t.previewUrl).slice(0, 400),
          art: typeof t.art === 'string' && /^https:\/\//.test(t.art) ? t.art.slice(0, 400) : '',
          year: t.year ? String(t.year).slice(0, 8) : ''
        }));
      if (cleanTracks.length < 3) {
        try { ws.send(JSON.stringify({ type: 'error', message: 'Need at least 3 playable tracks to start.' })); } catch {}
        return;
      }
      if (msg.packLabel) state.packLabel = String(msg.packLabel).slice(0, 48);
      state.tracks = cleanTracks;
      state.roundsWanted = cleanTracks.length;
      const online = this.connectedPids();
      for (const k of Object.keys(state.players)) {
        if (!online.has(k)) delete state.players[k];
        else state.players[k].score = 0;
      }
      await this.startRound(state, 0);
      return;
    }

    if (msg.type === 'guess' && state.phase === 'playing') {
      const curTrack = state.tracks[state.roundIdx];
      if (!curTrack || !state.players[pid]) return;
      const prev = state.roundResults[pid] || { solved: false, pts: 0, tries: 0, order: 0 };
      if (prev.solved || prev.tries >= MAX_GUESSES) return;

      const guessTitle = String(msg.title || '').trim().slice(0, 120);
      if (!guessTitle) return;
      prev.tries += 1;

      if (titlesMatch(guessTitle, curTrack.title)) {
        const now = Date.now();
        const elapsed = Math.max(0, Math.min(ROUND_MS, now - (state.roundStartedAt || now)));
        const solvedSoFar = Object.values(state.roundResults).filter((r) => r && r.solved).length;
        const speedPts = Math.max(400, 1000 - Math.round((600 * elapsed) / ROUND_MS));
        const firstBonus = solvedSoFar === 0 ? 100 : 0;
        const pts = speedPts + firstBonus;
        prev.solved = true;
        prev.pts = pts;
        prev.order = solvedSoFar + 1;
        state.roundResults[pid] = prev;
        state.players[pid].score = (state.players[pid].score || 0) + pts;
        this.writeState(state);

        try { ws.send(JSON.stringify({ type: 'guess_result', ok: true, pts, first: solvedSoFar === 0, tries: prev.tries })); } catch {}
        this.broadcast({
          type: 'feed',
          pid,
          name: state.players[pid].name,
          pts,
          order: prev.order
        });

        const online = this.connectedPids();
        const allDone = [...online].every((id) => {
          const r = state.roundResults[id];
          return r && (r.solved || r.tries >= MAX_GUESSES);
        });
        if (allDone) {
          await this.revealRound(state);
        } else {
          this.broadcastState(state);
        }
      } else {
        state.roundResults[pid] = prev;
        this.writeState(state);
        try {
          ws.send(JSON.stringify({
            type: 'guess_result',
            ok: false,
            tries: prev.tries,
            left: Math.max(0, MAX_GUESSES - prev.tries),
            guessTitle
          }));
        } catch {}

        const online = this.connectedPids();
        const allDone = [...online].every((id) => {
          const r = state.roundResults[id];
          return r && (r.solved || r.tries >= MAX_GUESSES);
        });
        if (allDone) await this.revealRound(state);
        else this.broadcastState(state);
      }
      return;
    }

    if (msg.type === 'reset_lobby' && pid === state.hostPid) {
      state.phase = 'lobby';
      state.tracks = [];
      state.roundIdx = 0;
      state.roundResults = {};
      this.writeState(state);
      await this.ctx.storage.deleteAlarm();
      this.broadcastState(state);
    }
  }

  async webSocketClose(ws) {
    const state = this.readState();
    this.ensureHost(state);
    this.writeState(state);
    this.broadcastState(state);
  }

  async webSocketError(ws) {
    const state = this.readState();
    this.ensureHost(state);
    this.writeState(state);
    this.broadcastState(state);
  }

  async alarm() {
    const state = this.readState();
    const now = Date.now();
    if (state.phase === 'playing' && now >= (state.roundEndsAt || 0) - 50) {
      await this.revealRound(state);
      return;
    }
    if (state.phase === 'reveal' && now >= (state.revealEndsAt || 0) - 50) {
      if (state.roundIdx + 1 < state.tracks.length) {
        await this.startRound(state, state.roundIdx + 1);
      } else {
        await this.finishGame(state);
      }
    }
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const parts = url.pathname.split('/').filter(Boolean);
    const rawCode = (parts[parts.length - 1] || url.searchParams.get('code') || '').toUpperCase();
    if (!/^[A-Z0-9]{4,6}$/.test(rawCode)) {
      return Response.json({ ok: false, error: 'Invalid room code' }, { status: 400 });
    }
    const stub = env.PARTY_ROOMS.getByName(rawCode);
    const forwardUrl = new URL(request.url);
    forwardUrl.searchParams.set('code', rawCode);
    return stub.fetch(new Request(forwardUrl.toString(), request));
  }
};
