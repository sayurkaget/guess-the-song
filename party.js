/* TuneUp Live Party Rooms: Real-time multiplayer guess-the-song client (WebSocket + Durable Objects). */
(function (root) {
  'use strict';

  const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const PACKS = [
    { id: 'hits', labelEn: 'Global Hits', labelEs: 'Éxitos Globales', filter: (s) => (s.tier || 5) <= 2 },
    { id: 'y20', labelEn: '2020s Hits', labelEs: 'Éxitos 2020s', filter: (s) => s.year >= 2020 && (s.tier || 5) <= 3 },
    { id: 'y10', labelEn: '2010s Hits', labelEs: 'Éxitos 2010s', filter: (s) => s.year >= 2010 && s.year <= 2019 && (s.tier || 5) <= 3 },
    { id: 'y00', labelEn: '2000s Throwbacks', labelEs: 'Clásicos 2000s', filter: (s) => s.year >= 2000 && s.year <= 2009 && (s.tier || 5) <= 3 },
    { id: 'old', labelEn: '80s & 90s Classics', labelEs: 'Clásicos 80s y 90s', filter: (s) => s.year < 2000 && (s.tier || 5) <= 3 },
    { id: 'pop', labelEn: 'Pop Anthems', labelEs: 'Pop', filter: (s) => s.genre === 'pop' && (s.tier || 5) <= 3 },
    { id: 'hiphop', labelEn: 'Hip-Hop & Rap', labelEs: 'Hip-Hop', filter: (s) => s.genre === 'hiphop' && (s.tier || 5) <= 3 },
    { id: 'rock', labelEn: 'Rock Classics', labelEs: 'Rock', filter: (s) => s.genre === 'rock' && (s.tier || 5) <= 3 }
  ];

  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const B = () => root.TuneUpPartyBridge || null;
  const isEs = () => Boolean(B() && B().getLang && B().getLang() === 'es');
  const t = (en, es) => (isEs() ? es : en);

  function getPid() {
    try {
      let id = localStorage.getItem('tl:party:pid');
      if (!id) {
        id = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : ('p' + Math.random().toString(36).slice(2, 12));
        localStorage.setItem('tl:party:pid', id);
      }
      return id;
    } catch (e) {
      return 'p' + Math.random().toString(36).slice(2, 12);
    }
  }

  function getSavedName() {
    try { return (localStorage.getItem('tl:party:name') || '').trim().slice(0, 20); } catch (e) { return ''; }
  }
  function saveName(nm) {
    try { localStorage.setItem('tl:party:name', nm); } catch (e) {}
  }

  function randomCode() {
    let out = '';
    for (let i = 0; i < 4; i++) out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    return out;
  }

  let ws = null;
  let pingTid = 0;
  let tickRaf = 0;
  let reconnectTid = 0;
  let partyAudio = null;
  let lastPlayedRoundKey = '';
  let clockOffsetMs = 0;

  const st = {
    view: 'entry', // 'entry' | 'connecting' | 'room'
    code: '',
    myPid: getPid(),
    myName: getSavedName(),
    packId: 'hits',
    customArtist: null, // { id, name }
    roundsWanted: 5,
    preparing: false,
    errorMsg: '',
    server: null,
    myRoundSolved: false,
    myRoundPts: 0,
    myRoundTries: 0,
    lastWrongTitle: '',
    feed: [],
    audioState: 'idle', // 'idle' | 'playing' | 'paused' | 'blocked'
    ddItems: [],
    ddSel: -1
  };

  function stopPartyAudio() {
    if (partyAudio) {
      try { partyAudio.pause(); partyAudio.removeAttribute('src'); partyAudio.load(); } catch (e) {}
    }
    st.audioState = 'idle';
  }

  function closeSocket() {
    clearInterval(pingTid);
    clearTimeout(reconnectTid);
    cancelAnimationFrame(tickRaf);
    pingTid = 0; reconnectTid = 0; tickRaf = 0;
    if (ws) {
      ws.onclose = null;
      ws.onerror = null;
      ws.onmessage = null;
      try { ws.close(1000, 'leave'); } catch (e) {}
      ws = null;
    }
  }

  function playPreview(url, isAuto) {
    if (!url) return;
    if (!partyAudio && typeof Audio === 'function') {
      partyAudio = new Audio();
      partyAudio.preload = 'auto';
      partyAudio.addEventListener('ended', () => {
        st.audioState = 'paused';
        syncPlayBtn();
      });
      partyAudio.addEventListener('pause', () => {
        if (!partyAudio.ended && st.audioState === 'playing') {
          st.audioState = 'paused';
          syncPlayBtn();
        }
      });
      partyAudio.addEventListener('playing', () => {
        st.audioState = 'playing';
        syncPlayBtn();
      });
    }
    if (!partyAudio) return;
    const br = B();
    partyAudio.volume = br && br.getVol ? br.getVol() : 0.9;
    if (partyAudio.src !== url) {
      partyAudio.src = url;
      partyAudio.currentTime = 0;
    } else if (!isAuto && st.audioState === 'playing') {
      partyAudio.pause();
      st.audioState = 'paused';
      syncPlayBtn();
      return;
    } else if (!isAuto) {
      partyAudio.currentTime = 0;
    }
    partyAudio.play().then(() => {
      st.audioState = 'playing';
      syncPlayBtn();
    }).catch(() => {
      st.audioState = 'blocked';
      syncPlayBtn();
    });
  }

  function syncPlayBtn() {
    const btn = $('#ptPlayBtn');
    const hint = $('#ptPlayHint');
    if (!btn) return;
    const playing = st.audioState === 'playing';
    btn.classList.toggle('is-playing', playing);
    btn.setAttribute('aria-label', playing ? t('Pause audio', 'Pausar audio') : t('Play song clip', 'Reproducir clip'));
    if (hint) {
      hint.textContent = st.audioState === 'blocked'
        ? t('Tap Play to unmute live audio', 'Toca Play para activar el audio en vivo')
        : playing
        ? t('Playing live clip · Tap to replay', 'Sonando en vivo · Toca para repetir')
        : t('Tap to replay clip from start', 'Toca para repetir el clip');
    }
  }

  function startTimerLoop() {
    cancelAnimationFrame(tickRaf);
    const loop = () => {
      const sv = st.server;
      if (!sv || (sv.phase !== 'playing' && sv.phase !== 'reveal')) return;
      const now = Date.now() + clockOffsetMs;
      const end = sv.phase === 'playing' ? sv.roundEndsAt : sv.revealEndsAt;
      const dur = sv.phase === 'playing' ? 18000 : 5500;
      const leftMs = Math.max(0, (end || 0) - now);
      const frac = Math.max(0, Math.min(1, leftMs / dur));
      const bar = $('#ptTimerFill');
      if (bar) bar.style.transform = `scaleX(${frac.toFixed(3)})`;
      const secEl = $('#ptTimerSec');
      if (secEl) secEl.textContent = Math.ceil(leftMs / 1000) + 's';
      tickRaf = requestAnimationFrame(loop);
    };
    tickRaf = requestAnimationFrame(loop);
  }

  function connectRoom(code) {
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length < 4) {
      st.errorMsg = t('Enter a 4-letter room code.', 'Ingresa un código de sala de 4 letras.');
      render();
      return;
    }
    const nameInput = $('#ptNameInput');
    const nm = (nameInput ? nameInput.value : st.myName).trim().slice(0, 20) || ('Player ' + Math.floor(10 + Math.random() * 89));
    st.myName = nm;
    saveName(nm);
    st.code = clean;
    st.view = 'connecting';
    st.errorMsg = '';
    st.feed = [];
    lastPlayedRoundKey = '';
    closeSocket();
    render();

    const br = B();
    if (br && br.syncRoute) {
      br.syncRoute('party', { query: 'room=' + clean, title: `Party Room ${clean} | TuneUp` });
    }

    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${proto}//${location.host}/api/party/${encodeURIComponent(clean)}?pid=${encodeURIComponent(st.myPid)}&name=${encodeURIComponent(st.myName)}`;
    try {
      ws = new WebSocket(wsUrl);
    } catch (e) {
      st.view = 'entry';
      st.errorMsg = t('Could not connect to Party server.', 'No se pudo conectar al servidor.');
      render();
      return;
    }

    ws.onopen = () => {
      clearInterval(pingTid);
      pingTid = setInterval(() => {
        if (ws && ws.readyState === 1) {
          try { ws.send('ping'); } catch (e) {}
        }
      }, 22000);
    };

    ws.onmessage = (ev) => {
      if (ev.data === 'pong') return;
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (!msg || typeof msg !== 'object') return;

      if (msg.type === 'welcome') {
        st.myPid = msg.pid || st.myPid;
        return;
      }
      if (msg.type === 'error') {
        if (br && br.toast) br.toast(msg.message || 'Error');
        st.preparing = false;
        render();
        return;
      }
      if (msg.type === 'react') {
        st.feed.unshift({ id: Date.now() + Math.random(), text: `${msg.emoji} ${msg.name}` });
        st.feed = st.feed.slice(0, 6);
        renderFeedOnly();
        return;
      }
      if (msg.type === 'feed') {
        const tag = msg.order === 1
          ? t(`⚡ ${msg.name} solved it first! (+${msg.pts})`, `⚡ ¡${msg.name} acertó primero! (+${msg.pts})`)
          : t(`✓ ${msg.name} got it! (+${msg.pts})`, `✓ ¡${msg.name} acertó! (+${msg.pts})`);
        st.feed.unshift({ id: Date.now() + Math.random(), text: tag, win: true });
        st.feed = st.feed.slice(0, 6);
        renderFeedOnly();
        return;
      }
      if (msg.type === 'guess_result') {
        st.myRoundTries = msg.tries || st.myRoundTries;
        if (msg.ok) {
          st.myRoundSolved = true;
          st.myRoundPts = msg.pts || 0;
          st.lastWrongTitle = '';
          if (br && br.playSfx) br.playSfx('win');
        } else {
          st.lastWrongTitle = msg.guessTitle || '';
          if (br && br.playSfx) br.playSfx('wrong');
        }
        render();
        return;
      }
      if (msg.type === 'state') {
        if (msg.serverNow) clockOffsetMs = msg.serverNow - Date.now();
        const prevPhase = st.server ? st.server.phase : '';
        const prevRound = st.server ? st.server.roundIdx : -1;
        st.server = msg;
        st.view = 'room';
        st.preparing = false;

        const me = (msg.players || []).find((p) => p.pid === st.myPid);
        if (me) {
          st.myRoundSolved = !!me.solved;
          st.myRoundPts = me.roundPts || 0;
          st.myRoundTries = me.tries || 0;
        }
        if (msg.phase === 'playing' && (prevPhase !== 'playing' || prevRound !== msg.roundIdx)) {
          st.lastWrongTitle = '';
          st.feed = [];
          const rk = `${msg.code}:${msg.roundIdx}:${msg.roundStartedAt}`;
          if (rk !== lastPlayedRoundKey && msg.previewUrl) {
            lastPlayedRoundKey = rk;
            playPreview(msg.previewUrl, true);
          }
        } else if (msg.phase === 'reveal' && prevPhase !== 'reveal') {
          if (msg.answer && msg.answer.art && br && br.setAmbientArt) br.setAmbientArt(msg.answer.art);
        } else if (msg.phase === 'lobby') {
          stopPartyAudio();
          if (br && br.clearAmbientArt) br.clearAmbientArt();
        }
        render();
        if (msg.phase === 'playing' || msg.phase === 'reveal') startTimerLoop();
      }
    };

    ws.onclose = () => {
      const hostEl = $('#partyGame');
      if (!hostEl || hostEl.hidden || st.view === 'entry') return;
      clearTimeout(reconnectTid);
      reconnectTid = setTimeout(() => {
        if (st.code && $('#partyGame') && !$('#partyGame').hidden) connectRoom(st.code);
      }, 1800);
    };

    ws.onerror = () => {
      if (st.view === 'connecting') {
        st.view = 'entry';
        st.errorMsg = t('Party room unavailable right now. Please try again.', 'Sala no disponible en este momento. Inténtalo de nuevo.');
        closeSocket();
        render();
      }
    };
  }

  function renderFeedOnly() {
    const box = $('#ptFeed');
    if (!box) return;
    box.innerHTML = st.feed.map((f) => `<span class="pt-feed-chip${f.win ? ' is-win' : ''}">${esc(f.text)}</span>`).join('');
  }

  async function hostStartParty() {
    const br = B();
    if (!br || st.preparing || !ws || ws.readyState !== 1) return;
    st.preparing = true;
    render();
    try {
      await br.ensureSongsLoaded();
      let pool = [];
      let packLabel = 'Global Hits';
      if (st.customArtist) {
        packLabel = st.customArtist.name;
        try {
          pool = await br.fetchArtistSongs(st.customArtist.id);
        } catch (e) {
          const nTarget = br.norm(st.customArtist.name);
          pool = (br.getCatalog() || []).filter((s) => br.norm(s.artist) === nTarget);
        }
      } else {
        const pack = PACKS.find((p) => p.id === st.packId) || PACKS[0];
        packLabel = isEs() ? pack.labelEs : pack.labelEn;
        pool = (br.getCatalog() || []).filter(pack.filter);
      }
      if (pool.length < st.roundsWanted) pool = (br.getCatalog() || []).slice();

      // Shuffle and resolve N valid studio audio previews
      const shuffled = pool.slice();
      for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const tmp = shuffled[i]; shuffled[i] = shuffled[j]; shuffled[j] = tmp;
      }

      const chosen = [];
      const seenArtists = new Set();
      let cursor = 0;
      while (chosen.length < st.roundsWanted && cursor < shuffled.length && cursor < 45) {
        const cand = shuffled[cursor++];
        if (!st.customArtist && seenArtists.has(cand.artist) && shuffled.length > 30) continue;
        try {
          const meta = cand.pre && cand.pre.preview ? cand.pre : await br.resolveSong(cand);
          if (meta && meta.preview && /^https:\/\//.test(meta.preview)) {
            seenArtists.add(cand.artist);
            chosen.push({
              title: cand.title,
              artist: cand.artist,
              previewUrl: meta.preview,
              art: meta.art || cand.art || '',
              year: cand.year || ''
            });
          }
        } catch (e) {}
      }

      if (chosen.length < 3) {
        st.preparing = false;
        if (br.toast) br.toast(t('Could not load enough song previews. Try another pack.', 'No se pudieron cargar suficientes clips. Prueba otro paquete.'));
        render();
        return;
      }

      ws.send(JSON.stringify({ type: 'start', packLabel, tracks: chosen }));
    } catch (e) {
      st.preparing = false;
      if (br && br.toast) br.toast(t('Failed to start party.', 'Error al iniciar la sala.'));
      render();
    }
  }

  function render() {
    const host = $('#partyGame');
    if (!host || host.hidden) return;
    const br = B();

    if (st.view === 'entry' || st.view === 'connecting') {
      const busy = st.view === 'connecting';
      host.innerHTML =
        `<div class="gamebar">` +
          `<button class="backbtn" id="ptLeaveBtn" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${esc(t('Change mode', 'Cambiar modo'))}</span></button>` +
          `<span class="mode-pill is-teal">${esc(t('LIVE PARTY', 'SALA EN VIVO'))}</span>` +
        `</div>` +
        `<div class="pt-card pt-entry-card">` +
          `<div class="pt-hero-head">` +
            `<h2>${esc(t('Play Guess the Song Live with Friends', 'Juega Adivina la Canción en Vivo con Amigos'))}</h2>` +
            `<p>${esc(t('Create a room in one tap, share the 4-letter code, and race on synchronized audio clips.', 'Crea una sala en un toque, comparte el código de 4 letras y compite en tiempo real.'))}</p>` +
          `</div>` +
          `<div class="pt-field-group">` +
            `<label class="pt-lbl" for="ptNameInput">${esc(t('Your nickname', 'Tu apodo'))}</label>` +
            `<input class="pt-input" id="ptNameInput" type="text" maxlength="20" placeholder="${esc(t('e.g. Alex', 'ej. Alex'))}" value="${esc(st.myName)}" ${busy ? 'disabled' : ''}>` +
          `</div>` +
          `<div class="pt-entry-grid">` +
            `<div class="pt-entry-box is-create">` +
              `<b>${esc(t('Host a new room', 'Crear sala nueva'))}</b>` +
              `<span>${esc(t('Pick any era, genre, or artist pack for up to 20 players.', 'Elige cualquier época, género o artista para hasta 20 jugadores.'))}</span>` +
              `<button class="btn solid pt-create-btn" id="ptCreateBtn" type="button" ${busy ? 'disabled' : ''}>${esc(busy ? t('Connecting...', 'Conectando...') : t('Create Party Room', 'Crear Sala'))}</button>` +
            `</div>` +
            `<div class="pt-entry-box">` +
              `<b>${esc(t('Have a room code?', '¿Tienes código de sala?'))}</b>` +
              `<div class="pt-join-row">` +
                `<input class="pt-input pt-code-input" id="ptCodeInput" type="text" maxlength="6" placeholder="ABCD" aria-label="${esc(t('4-letter room code', 'Código de sala de 4 letras'))}" value="${esc(st.code)}" ${busy ? 'disabled' : ''}>` +
                `<button class="btn ghostbtn pt-join-btn" id="ptJoinBtn" type="button" ${busy ? 'disabled' : ''}>${esc(t('Join', 'Unirse'))}</button>` +
              `</div>` +
            `</div>` +
          `</div>` +
          (st.errorMsg ? `<p class="pt-err" role="alert">${esc(st.errorMsg)}</p>` : '') +
        `</div>`;

      $('#ptLeaveBtn').onclick = () => leaveParty();
      $('#ptCreateBtn').onclick = () => connectRoom(randomCode());
      const joinAct = () => {
        const c = ($('#ptCodeInput') && $('#ptCodeInput').value) || '';
        connectRoom(c);
      };
      $('#ptJoinBtn').onclick = joinAct;
      $('#ptCodeInput').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); joinAct(); } };
      return;
    }

    const sv = st.server;
    if (!sv) return;
    const isHost = sv.hostPid === st.myPid;
    const players = sv.players || [];
    const inviteUrl = `${br ? br.siteUrl() : (location.origin + '/')}party?room=${encodeURIComponent(sv.code)}`;

    const topBar =
      `<div class="gamebar pt-topbar">` +
        `<button class="backbtn" id="ptLeaveBtn" type="button"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 6 9 12l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span>${esc(t('Leave room', 'Salir'))}</span></button>` +
        `<div class="pt-room-badge" id="ptCopyCodeBtn" role="button" tabindex="0" title="${esc(t('Click to copy invite link', 'Clic para copiar enlace'))}">` +
          `<small>${esc(t('ROOM', 'SALA'))}</small><b>${esc(sv.code)}</b>` +
        `</div>` +
      `</div>`;

    if (sv.phase === 'lobby') {
      const packPills = PACKS.map((p) => {
        const active = !st.customArtist && st.packId === p.id;
        return `<button type="button" class="pt-pack-pill${active ? ' is-on' : ''}" data-pack="${esc(p.id)}" ${!isHost || st.preparing ? 'disabled' : ''}>${esc(isEs() ? p.labelEs : p.labelEn)}</button>`;
      }).join('');

      const activePackText = st.customArtist
        ? `${t('Artist:', 'Artista:')} ${st.customArtist.name}`
        : sv.packLabel;

      host.innerHTML =
        topBar +
        `<div class="pt-card">` +
          `<div class="pt-lobby-banner">` +
            `<div class="pt-code-hero">` +
              `<span class="pt-kicker">${esc(t('INVITE FRIENDS · ROOM CODE', 'INVITA AMIGOS · CÓDIGO'))}</span>` +
              `<div class="pt-big-code">${esc(sv.code)}</div>` +
              `<p class="pt-pack-sub">${esc(t('Selected pack:', 'Paquete:'))} <b>${esc(activePackText)}</b> · ${sv.roundsWanted || st.roundsWanted} ${esc(t('rounds', 'rondas'))}</p>` +
            `</div>` +
            `<div class="pt-invite-actions">` +
              `<button class="btn solid icon-btn" id="ptInviteBtn" type="button"><svg class="btn-ico" viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5" r="2.6" fill="currentColor"/><circle cx="6" cy="12" r="2.6" fill="currentColor"/><circle cx="18" cy="19" r="2.6" fill="currentColor"/><path d="M15.6 6.3 8.4 10.7M8.4 13.3l7.2 4.4" stroke="currentColor" stroke-width="1.8" fill="none"/></svg><span>${esc(t('Copy invite link', 'Copiar enlace'))}</span></button>` +
              `<div class="pt-react-bar" aria-label="Reactions">` +
                ['🔥', '🎵', '👏', '⚡', '😂'].map((em) => `<button type="button" class="pt-react-btn" data-em="${em}">${em}</button>`).join('') +
              `</div>` +
            `</div>` +
          `</div>` +
          `<div class="pt-feed" id="ptFeed"></div>` +
          `<div class="pt-players-sec">` +
            `<div class="pt-sec-head"><span>${esc(t('Players in room', 'Jugadores en la sala'))} (${players.filter((p) => p.online).length})</span></div>` +
            `<ul class="pt-player-grid">` +
              players.filter((p) => p.online).map((p) =>
                `<li class="pt-player-chip${p.pid === st.myPid ? ' is-me' : ''}">` +
                  `<span class="pt-av">${esc((p.name || '?').slice(0, 2).toUpperCase())}</span>` +
                  `<b>${esc(p.name)}</b>` +
                  (p.isHost ? `<span class="pt-host-tag">${esc(t('HOST', 'HOST'))}</span>` : '') +
                `</li>`
              ).join('') +
            `</ul>` +
          `</div>` +
          (isHost
            ? `<div class="pt-host-config">` +
                `<div class="pt-sec-head"><span>${esc(t('Music Pack', 'Paquete Musical'))}</span>` +
                  `<div class="seg pt-rounds-seg">` +
                    `<button type="button" data-r="5" aria-pressed="${st.roundsWanted === 5}">5 ${esc(t('songs', 'canciones'))}</button>` +
                    `<button type="button" data-r="10" aria-pressed="${st.roundsWanted === 10}">10 ${esc(t('songs', 'canciones'))}</button>` +
                  `</div>` +
                `</div>` +
                `<div class="pt-pack-grid">${packPills}</div>` +
                `<div class="pt-artist-pick">` +
                  `<input class="pt-input" id="ptArtistQ" type="text" placeholder="${esc(t('Or search an artist (e.g. Taylor Swift, Drake)...', 'O busca un artista (ej. Taylor Swift, Drake)...'))}" value="${esc(st.customArtist ? st.customArtist.name : '')}" ${st.preparing ? 'disabled' : ''}>` +
                  `<div class="pt-artist-dd" id="ptArtistDD" hidden></div>` +
                `</div>` +
                `<button class="btn solid pt-start-btn" id="ptStartBtn" type="button" ${st.preparing ? 'disabled' : ''}>` +
                  `${esc(st.preparing ? t('Loading studio audio clips...', 'Cargando clips de audio...') : t('Start Live Party', 'Empezar Partida en Vivo'))}` +
                `</button>` +
              `</div>`
            : `<p class="pt-wait-note">${esc(t('Waiting for the host to start the party...', 'Esperando a que el anfitrión inicie la partida...'))}</p>`) +
        `</div>`;

      bindCommonRoomEvents(inviteUrl);
      renderFeedOnly();
      if (isHost) bindHostConfigEvents();
      return;
    }

    if (sv.phase === 'playing' || sv.phase === 'reveal') {
      const isReveal = sv.phase === 'reveal';
      const ans = sv.answer;
      const triesLeft = Math.max(0, 4 - st.myRoundTries);
      host.innerHTML =
        topBar +
        `<div class="pt-card pt-arena-card">` +
          `<div class="pt-round-head">` +
            `<span class="pt-round-pill">${esc(t(`Round ${sv.roundIdx + 1} of ${sv.totalRounds}`, `Ronda ${sv.roundIdx + 1} de ${sv.totalRounds}`))} · ${esc(sv.packLabel)}</span>` +
            `<span class="pt-timer-num" id="ptTimerSec">--</span>` +
          `</div>` +
          `<div class="pt-timer-track"><div class="pt-timer-fill${isReveal ? ' is-reveal' : ''}" id="ptTimerFill"></div></div>` +
          (isReveal && ans
            ? `<div class="pt-reveal-box">` +
                (ans.art ? `<img class="pt-rev-art" src="${esc(ans.art)}" alt="">` : '') +
                `<div class="pt-rev-copy">` +
                  `<span class="pt-kicker">${esc(st.myRoundSolved ? t(`SOLVED · +${st.myRoundPts} PTS`, `ACERTASTE · +${st.myRoundPts} PTS`) : t('ROUND ANSWER', 'RESPUESTA'))}</span>` +
                  `<h3>${esc(ans.title)}</h3>` +
                  `<p>${esc(ans.artist)}${ans.year ? ' · ' + esc(ans.year) : ''}</p>` +
                `</div>` +
              `</div>`
            : `<div class="pt-play-stage">` +
                `<button class="pt-play-btn${st.audioState === 'playing' ? ' is-playing' : ''}" id="ptPlayBtn" type="button" aria-label="${esc(t('Play song clip', 'Reproducir clip'))}">` +
                  `<svg class="ico-p" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5.2v13.6L18.4 12 7 5.2Z" fill="currentColor"/></svg>` +
                `</button>` +
                `<p class="pt-play-hint" id="ptPlayHint"></p>` +
                (st.myRoundSolved
                  ? `<div class="pt-solved-banner"><b>${esc(t(`You got it! +${st.myRoundPts} pts`, `¡Acertaste! +${st.myRoundPts} pts`))}</b><span>${esc(t('Waiting for remaining players...', 'Esperando a los demás jugadores...'))}</span></div>`
                  : triesLeft <= 0
                  ? `<div class="pt-out-banner">${esc(t('Out of guesses for this round. Hang tight for the reveal!', 'Sin intentos en esta ronda. ¡Espera la respuesta!'))}</div>`
                  : `<div class="pt-guess-box">` +
                      `<div class="pt-search-wrap">` +
                        `<input class="pt-input pt-guess-input" id="ptGuessQ" type="text" autocomplete="off" spellcheck="false" placeholder="${esc(t('Type song title to guess fast...', 'Escribe el título de la canción...'))}">` +
                        `<div class="pt-song-dd" id="ptSongDD" hidden></div>` +
                      `</div>` +
                      `<div class="pt-tries-row">` +
                        `<span>${esc(t(`${triesLeft} tries left · Faster guess = more points`, `${triesLeft} intentos · Más rápido = más puntos`))}</span>` +
                        (st.lastWrongTitle ? `<b class="pt-wrong-lbl">${esc(t(`Not "${st.lastWrongTitle}"`, `No es "${st.lastWrongTitle}"`))}</b>` : '') +
                      `</div>` +
                    `</div>`) +
              `</div>`) +
          `<div class="pt-feed" id="ptFeed"></div>` +
          `<div class="pt-board">` +
            `<div class="pt-sec-head"><span>${esc(t('Live Leaderboard', 'Tabla en Vivo'))}</span></div>` +
            `<ol class="pt-lb-list">` +
              players.map((p, idx) =>
                `<li class="pt-lb-row${p.pid === st.myPid ? ' is-me' : ''}${p.solved ? ' is-solved' : ''}">` +
                  `<span class="pt-rank">#${idx + 1}</span>` +
                  `<span class="pt-lb-name">${esc(p.name)}${p.solved ? ` <small class="pt-plus">+${p.roundPts}</small>` : ''}</span>` +
                  `<b class="pt-lb-score">${p.score}</b>` +
                `</li>`
              ).join('') +
            `</ol>` +
          `</div>` +
        `</div>`;

      bindCommonRoomEvents(inviteUrl);
      renderFeedOnly();
      syncPlayBtn();
      const playBtn = $('#ptPlayBtn');
      if (playBtn) playBtn.onclick = () => playPreview(sv.previewUrl, false);
      bindGuessDropdown();
      return;
    }

    if (sv.phase === 'finished') {
      const winner = players[0];
      const meRank = players.findIndex((p) => p.pid === st.myPid) + 1;
      const meObj = players.find((p) => p.pid === st.myPid);
      host.innerHTML =
        topBar +
        `<div class="pt-card pt-final-card">` +
          `<span class="pt-kicker">${esc(t('PARTY COMPLETE', 'PARTIDA TERMINADA'))} · ${esc(sv.packLabel)}</span>` +
          `<h2 class="pt-winner-title">${esc(winner ? t(`🏆 ${winner.name} wins with ${winner.score} pts!`, `🏆 ¡${winner.name} gana con ${winner.score} pts!`) : t('Party Complete!', '¡Partida Terminada!'))}</h2>` +
          `<ol class="pt-lb-list is-final">` +
            players.map((p, idx) =>
              `<li class="pt-lb-row${p.pid === st.myPid ? ' is-me' : ''}${idx === 0 ? ' is-gold' : ''}">` +
                `<span class="pt-rank">${idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : ('#' + (idx + 1))}</span>` +
                `<span class="pt-lb-name">${esc(p.name)}</span>` +
                `<b class="pt-lb-score">${p.score} pts</b>` +
              `</li>`
            ).join('') +
          `</ol>` +
          (Array.isArray(sv.history) && sv.history.length
            ? `<div class="pt-hist-sec">` +
                `<div class="pt-sec-head"><span>${esc(t('Songs Played', 'Canciones Jugadas'))}</span></div>` +
                `<div class="pt-hist-list">` +
                  sv.history.map((tr, i) =>
                    `<div class="pt-hist-item">` +
                      (tr.art ? `<img src="${esc(tr.art)}" alt="">` : '') +
                      `<div><b>${i + 1}. ${esc(tr.title)}</b><span>${esc(tr.artist)}</span></div>` +
                    `</div>`
                  ).join('') +
                `</div>` +
              `</div>`
            : '') +
          `<div class="pt-final-actions">` +
            (isHost
              ? `<button class="btn solid" id="ptRematchBtn" type="button">${esc(t('Play Again (Room Lobby)', 'Jugar Otra Vez'))}</button>`
              : `<p class="pt-wait-note">${esc(t('Waiting for host to start a rematch...', 'Esperando al anfitrión para otra partida...'))}</p>`) +
            `<button class="btn ghostbtn score-card-btn" id="ptCardBtn" type="button">${esc(t('Score card', 'Tarjeta PNG'))}</button>` +
          `</div>` +
        `</div>`;

      bindCommonRoomEvents(inviteUrl);
      const rem = $('#ptRematchBtn');
      if (rem && ws && ws.readyState === 1) {
        rem.onclick = () => ws.send(JSON.stringify({ type: 'reset_lobby' }));
      }
      const cardBtn = $('#ptCardBtn');
      if (cardBtn && br && br.shareScoreCard) {
        cardBtn.onclick = () => {
          br.shareScoreCard({
            kind: 'mini',
            gameId: 'cover',
            gameName: 'LIVE PARTY · ' + sv.code,
            won: meRank === 1,
            scoreMain: meObj ? String(meObj.score) : '0',
            scoreSub: 'pts',
            verdict: meRank === 1 ? t('1st Place Victory!', '¡1er Lugar!') : t(`Finished #${meRank} of ${players.length}`, `Puesto #${meRank} de ${players.length}`),
            subtitle: `${sv.packLabel} · ${sv.totalRounds} ${t('songs', 'canciones')}`,
            pips: players.slice(0, 5).map((_, idx) => idx === 0 ? 'right' : 'near'),
            note: winner ? `Winner: ${winner.name} (${winner.score} pts)` : 'Live Party Standings',
            url: inviteUrl,
            shareText: `TuneUp Live Party (${sv.packLabel}) · #${meRank} (${meObj ? meObj.score : 0} pts)\nJoin room: ${inviteUrl}`
          });
        };
      }
    }
  }

  function bindCommonRoomEvents(inviteUrl) {
    const br = B();
    const leaveBtn = $('#ptLeaveBtn');
    if (leaveBtn) leaveBtn.onclick = () => leaveParty();
    const copyFn = () => {
      if (br && br.copyText) br.copyText(inviteUrl, t('Party invite link copied!', '¡Enlace de sala copiado!'));
    };
    const codeBadge = $('#ptCopyCodeBtn');
    if (codeBadge) {
      codeBadge.onclick = copyFn;
      codeBadge.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); copyFn(); } };
    }
    const invBtn = $('#ptInviteBtn');
    if (invBtn) invBtn.onclick = copyFn;
    document.querySelectorAll('.pt-react-btn').forEach((b) => {
      b.onclick = () => {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type: 'react', emoji: b.dataset.em }));
      };
    });
  }

  function bindHostConfigEvents() {
    const br = B();
    document.querySelectorAll('.pt-pack-pill').forEach((b) => {
      b.onclick = () => {
        st.customArtist = null;
        st.packId = b.dataset.pack;
        const pack = PACKS.find((p) => p.id === st.packId) || PACKS[0];
        if (ws && ws.readyState === 1) {
          ws.send(JSON.stringify({ type: 'config', packLabel: isEs() ? pack.labelEs : pack.labelEn, roundsWanted: st.roundsWanted }));
        }
        render();
      };
    });
    document.querySelectorAll('.pt-rounds-seg button').forEach((b) => {
      b.onclick = () => {
        st.roundsWanted = Number(b.dataset.r) === 10 ? 10 : 5;
        if (ws && ws.readyState === 1) {
          const lbl = st.customArtist ? st.customArtist.name : ((PACKS.find((p) => p.id === st.packId) || PACKS[0])[isEs() ? 'labelEs' : 'labelEn']);
          ws.send(JSON.stringify({ type: 'config', packLabel: lbl, roundsWanted: st.roundsWanted }));
        }
        render();
      };
    });
    const aq = $('#ptArtistQ');
    const add = $('#ptArtistDD');
    let searchTid = 0;
    if (aq && add && br) {
      aq.oninput = () => {
        const q = aq.value.trim();
        clearTimeout(searchTid);
        if (!q) { add.hidden = true; add.innerHTML = ''; return; }
        searchTid = setTimeout(async () => {
          let list = [];
          try { list = await br.searchArtists(q); } catch (e) {}
          if (!list.length) { add.hidden = true; return; }
          add.innerHTML = list.slice(0, 5).map((a) =>
            `<button type="button" class="pt-dd-item" data-id="${esc(a.id)}" data-name="${esc(a.name)}"><b>${esc(a.name)}</b><span>${esc(a.genre || '')}</span></button>`
          ).join('');
          add.hidden = false;
          add.querySelectorAll('.pt-dd-item').forEach((item) => {
            item.onclick = () => {
              st.customArtist = { id: item.dataset.id, name: item.dataset.name };
              add.hidden = true;
              if (ws && ws.readyState === 1) {
                ws.send(JSON.stringify({ type: 'config', packLabel: st.customArtist.name, roundsWanted: st.roundsWanted }));
              }
              render();
            };
          });
        }, 220);
      };
    }
    const startBtn = $('#ptStartBtn');
    if (startBtn) startBtn.onclick = () => hostStartParty();
  }

  function bindGuessDropdown() {
    const input = $('#ptGuessQ');
    const dd = $('#ptSongDD');
    const br = B();
    if (!input || !dd || !br) return;
    br.ensureSongsLoaded();

    const submitTitle = (title, artist) => {
      if (!title || !ws || ws.readyState !== 1) return;
      input.value = '';
      dd.hidden = true;
      dd.innerHTML = '';
      ws.send(JSON.stringify({ type: 'guess', title, artist: artist || '' }));
    };

    input.oninput = () => {
      const q = input.value.trim();
      if (!q) { dd.hidden = true; dd.innerHTML = ''; st.ddItems = []; st.ddSel = -1; return; }
      const matches = br.searchSongs(q, 7) || [];
      st.ddItems = matches;
      st.ddSel = matches.length ? 0 : -1;
      if (!matches.length) { dd.hidden = true; dd.innerHTML = ''; return; }
      dd.innerHTML = matches.map((s, i) =>
        `<button type="button" class="pt-dd-item${i === 0 ? ' is-sel' : ''}" data-idx="${i}">` +
          (s.art ? `<img src="${esc(s.art)}" alt="">` : '') +
          `<div class="pt-dd-copy"><b>${esc(s.title)}</b><span>${esc(s.artist)}</span></div>` +
        `</button>`
      ).join('');
      dd.hidden = false;
      dd.querySelectorAll('.pt-dd-item').forEach((btn) => {
        btn.onclick = () => {
          const item = st.ddItems[Number(btn.dataset.idx)];
          if (item) submitTitle(item.title, item.artist);
        };
      });
    };

    input.onkeydown = (e) => {
      if (!dd.hidden && st.ddItems.length) {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          const dir = e.key === 'ArrowDown' ? 1 : -1;
          st.ddSel = (st.ddSel + dir + st.ddItems.length) % st.ddItems.length;
          dd.querySelectorAll('.pt-dd-item').forEach((b, idx) => b.classList.toggle('is-sel', idx === st.ddSel));
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          dd.hidden = true;
          return;
        }
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        if (!dd.hidden && st.ddSel >= 0 && st.ddItems[st.ddSel]) {
          const pick = st.ddItems[st.ddSel];
          submitTitle(pick.title, pick.artist);
        } else if (input.value.trim()) {
          submitTitle(input.value.trim(), '');
        }
      }
    };
    setTimeout(() => { try { input.focus(); } catch (e) {} }, 40);
  }

  function leaveParty() {
    closeSocket();
    stopPartyAudio();
    st.view = 'entry';
    st.server = null;
    const host = $('#partyGame');
    if (host) host.hidden = true;
    const br = B();
    if (br && br.showLobby) br.showLobby();
  }

  function open(roomCode, opts) {
    const br = B();
    if (br && br.prepareLobbySwitch) br.prepareLobbySwitch();
    const host = $('#partyGame');
    if (!host) return;
    host.hidden = false;
    const clean = String(roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length >= 4) {
      st.code = clean;
      connectRoom(clean);
    } else {
      closeSocket();
      stopPartyAudio();
      st.view = 'entry';
      st.errorMsg = '';
      if (br && br.syncRoute && !(opts && opts.skipRoute)) {
        br.syncRoute('party', { title: 'Live Music Party Rooms | TuneUp' });
      }
      render();
    }
  }

  function onHide() {
    closeSocket();
    stopPartyAudio();
    st.view = 'entry';
    st.server = null;
  }

  root.TuneUpParty = { open, onHide };
})(typeof window !== 'undefined' ? window : globalThis);
