const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

function makeNode(selector = '') {
  const attrs = {};
  const classes = new Set();
  const listeners = new Map();
  const el = {
    selector,
    hidden: false,
    disabled: false,
    value: '',
    textContent: '',
    innerHTML: '',
    options: [],
    selectedIndex: 0,
    children: [],
    style: {},
    dataset: {},
    classList: {
      add: (...c) => c.forEach((x) => classes.add(x)),
      remove: (...c) => c.forEach((x) => classes.delete(x)),
      toggle: (c, f) => {
        if (f === undefined) classes.has(c) ? classes.delete(c) : classes.add(c);
        else f ? classes.add(c) : classes.delete(c);
      },
      contains: (c) => classes.has(c)
    },
    get className() { return [...classes].join(' '); },
    set className(v) { classes.clear(); String(v || '').split(/\s+/).filter(Boolean).forEach((x) => classes.add(x)); },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    getAttribute: (k) => attrs[k] || '',
    hasAttribute: (k) => k in attrs,
    appendChild: (child) => { el.children.push(child); return child; },
    addEventListener: (ev, fn) => {
      if (!listeners.has(ev)) listeners.set(ev, []);
      listeners.get(ev).push(fn);
    },
    querySelectorAll: () => [],
    querySelector: () => null,
    focus: () => {},
    click: () => { if (typeof el.onclick === 'function') el.onclick(); }
  };
  return el;
}

function setupGame(options = {}) {
  const storage = new Map(options.storage || []);
  const nodes = new Map();
  const nodeFor = (sel) => {
    if (!nodes.has(sel)) nodes.set(sel, makeNode(sel));
    return nodes.get(sel);
  };
  // Pre-seed tab nodes on #statsTabs
  const tabNodes = ['overall', 'daily', 'duel', 'artist', 'badges'].map((t) => {
    const b = makeNode(t);
    b.dataset.tab = t;
    return b;
  });
  const statsTabs = nodeFor('#statsTabs');
  statsTabs.querySelectorAll = () => tabNodes;

  const songs = options.songs || [
    ['R U Mine?', 'Arctic Monkeys', 2, 'gl', 'rock', 2012, 'https://img/rumine', 1001],
    ['Do I Wanna Know?', 'Arctic Monkeys', 1, 'gl', 'rock', 2013, 'https://img/do', 1002],
    ['505', 'Arctic Monkeys', 1, 'gl', 'rock', 2007, 'https://img/505', 1003],
    ['Mr. Brightside', 'The Killers', 2, 'gl', 'rock', 2003, 'https://img/bright', 1004],
    ['Yellow', 'Coldplay', 1, 'gl', 'rock', 2000, 'https://img/yellow', 1005],
    ['Crying Lightning', 'Arctic Monkeys', 3, 'gl', 'indie', 2009, 'https://img/cl', 1006],
    ['Fluorescent Adolescent', 'Arctic Monkeys', 3, 'gl', 'rock', 2007, 'https://img/fa', 1007]
  ];

  const ctx = vm.createContext({
    window: { SONGS: songs },
    console, Map, Set, Array, Math, Date, AbortSignal,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    cancelAnimationFrame: () => {},
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: true }),
    history: { replaceState: () => {} },
    location: { origin: 'https://tuneup.my.id', pathname: '/', search: '', hash: '' },
    Audio: class extends EventTarget { pause() {} load() {} },
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: {
      createElement: (tag) => makeNode(tag),
      querySelector: (s) => nodeFor(s),
      querySelectorAll: () => [],
      addEventListener: () => {},
      body: {
        dataset: {},
        style: {
          _props: {},
          setProperty(k, v) { this._props[k] = String(v); },
          removeProperty(k) { delete this._props[k]; }
        },
        removeAttribute(attr) {
          if (attr === 'data-vibe') delete this.dataset.vibe;
          if (attr === 'data-diff') delete this.dataset.diff;
        }
      }
    },
    fetch: options.fetch || (async () => ({ ok: false, status: 500, text: async () => '{}' }))
  });

  vm.runInContext(fs.readFileSync(path.join(root, 'recordings.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'daily-pool-v1.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'daily.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'challenge.js'), 'utf8'), ctx);
  const src = fs.readFileSync(path.join(root, 'app.js'), 'utf8')
    .split('  /* ================= event ================= */')[0];
  vm.runInContext(src + '\nglobalThis.test={S,ALL,UI,slug,submitGuess,skip,searchIndex,startCustom,openCustom,clearRecentArtists,refreshPopularArtists,surprisePopularArtist,POPULAR_ARTISTS,localArtistMatches,dailyStats,allClassicStats,songStreak,finish,pickSong,getClassicAdaptiveProfile,recordClassicAdaptiveResult,getClassicSongAffinity,loadClassicSkillMap,warmAmbientArt,setAmbientArt,clearAmbientArt,ambientCache,ambientSampleUrl,showIncomingChallenge,filtered,computePoolForStage,isClassicEnglishSong,normalizeMulti,toggleMulti,formatMulti,GENRE_KEYS,ERA_KEYS,genreLabel,eraLabel};})();', ctx);
  return { t: ctx.test, nodes, storage, ctx, tabNodes };
}

test('guess history renders compact dynamic rows and prevents duplicate guesses in stage & dropdown', () => {
  const { t, nodes } = setupGame();
  const secret = t.ALL[0]; // R U Mine? - Arctic Monkeys
  const wrong = t.ALL[3];  // Mr. Brightside - The Killers
  const near = t.ALL[1];   // Do I Wanna Know? - Arctic Monkeys

  t.S.song = secret;
  t.S.meta = secret;
  t.S.guesses = [];
  t.UI.render();
  assert.equal(nodes.get('#guesses').hidden, true);
  assert.equal(nodes.get('#guesses').innerHTML, '');

  // Attempt 1: wrong guess
  t.submitGuess(wrong);
  assert.equal(t.S.guesses.length, 1);
  assert.equal(nodes.get('#guesses').hidden, false);
  assert.match(nodes.get('#guesses').innerHTML, /Mr\. Brightside/);
  assert.match(nodes.get('#guesses').innerHTML, /0\.1s/);

  // Duplicate attempt 1 does NOT burn try 2!
  t.submitGuess(wrong);
  assert.equal(t.S.guesses.length, 1);
  assert.match(nodes.get('#status').textContent, /Already tried/);

  // Attempt 2: skip
  t.skip();
  assert.equal(t.S.guesses.length, 2);
  assert.match(nodes.get('#guesses').innerHTML, /Skipped/);
  assert.match(nodes.get('#guesses').innerHTML, /0\.5s/);

  // Attempt 3: right artist (near)
  t.submitGuess(near);
  assert.equal(t.S.guesses.length, 3);
  assert.match(nodes.get('#guesses').innerHTML, /Right artist/);
  assert.match(nodes.get('#guesses').innerHTML, /2s/);

  // Dropdown marks tried entries disabled with Tried badge and UI.move skips them
  t.UI.openDD([near, wrong, secret]);
  const ddItems = nodes.get('#dd').children;
  assert.equal(ddItems[0].disabled, true);
  assert.equal(ddItems[1].disabled, true);
  assert.equal(ddItems[2].disabled, false);
  assert.match(ddItems[0].innerHTML, /Tried/);

  t.UI.move(1);
  assert.equal(t.UI.sel, 2); // skips indices 0 & 1!

  // Choosing disabled row does nothing
  t.UI.choose(0);
  assert.equal(t.S.guesses.length, 3);

  // Attempt 4: winning guess
  t.submitGuess(secret);
  assert.equal(t.S.won, true);
  assert.equal(t.S.guesses.length, 4);
  assert.match(nodes.get('#guesses').innerHTML, /8s/);
});

test('searchIndex returns more than 60 tracks for prolific artists', () => {
  const many = Array.from({ length: 85 }, (_, i) => [`Track ${i + 1}`, 'Taylor Swift', 4, 'gl', 'pop', 2020, 'https://img', 5000 + i]);
  const { t } = setupGame({ songs: many });
  const results = t.searchIndex('Taylor Swift');
  assert.equal(results.length, 85);
});

test('custom game shows recent/popular chips, falls back to local catalog when offline, and drops stale races', async () => {
  let resolveSlow;
  let calls = 0;
  const fetchMock = async (url) => {
    calls++;
    if (calls === 1) {
      return await new Promise((resolve) => { resolveSlow = resolve; });
    }
    throw new Error('offline');
  };
  const { t, nodes, storage } = setupGame({ fetch: fetchMock });

  t.openCustom();
  assert.equal(nodes.get('#customQuick').hidden, false);
  assert.match(nodes.get('#customQuick').innerHTML, /Popular artists/);
  assert.equal([...nodes.get('#customQuick').innerHTML.matchAll(/class="artist-chip"/g)].length, 8);

  // Local artist match works cleanly
  const localHits = t.localArtistMatches('arctic');
  assert.equal(localHits.length, 1);
  assert.equal(localHits[0].name, 'Arctic Monkeys');
  assert.match(localHits[0].genre, /5 tracks/);

  // Start slow first artist (stale), then immediately click second artist (local fallback succeeds!)
  nodes.get('#customModal').hidden = false;
  const pSlow = t.startCustom('999', 'Slow Artist');
  const pFast = t.startCustom('62820413', 'Arctic Monkeys');
  await pFast;

  // Fallback loaded Arctic Monkeys' 5 local songs and recorded recent artist
  assert.equal(t.S.custom.label, 'Arctic Monkeys');
  assert.equal(t.S.custom.songs.length, 5);
  const recent = JSON.parse(storage.get('tl:custom:recent'));
  assert.equal(recent[0].name, 'Arctic Monkeys');

  // Late completion of slow request must NOT overwrite active Arctic Monkeys session
  resolveSlow({
    ok: true,
    text: async () => JSON.stringify({
      results: Array.from({ length: 6 }, (_, i) => ({
        wrapperType: 'track', kind: 'song', trackId: 90 + i, trackName: `S${i}`, artistName: 'Slow Artist', previewUrl: 'https://p'
      }))
    })
  });
  await pSlow;
  assert.equal(t.S.custom.label, 'Arctic Monkeys');

  // Recent artists section now appears first when reopening #customModal, with a Clear button
  t.openCustom();
  assert.match(nodes.get('#customQuick').innerHTML, /Recent artists/);
  assert.match(nodes.get('#customQuick').innerHTML, /id="clearRecentArtists"/);

  // Clearing recent artists removes history and shows popular artists cleanly with Refresh button
  t.clearRecentArtists();
  assert.deepEqual(JSON.parse(storage.get('tl:custom:recent')), []);
  assert.doesNotMatch(nodes.get('#customQuick').innerHTML, /Recent artists/);
  assert.match(nodes.get('#customQuick').innerHTML, /Popular artists/);
  assert.match(nodes.get('#customQuick').innerHTML, /id="refreshPopularArtists"/);

  // Refreshing rotates through distinct non-overlapping batches across the 148-artist pool
  const readBatch = () => [...nodes.get('#customQuick').innerHTML.matchAll(/data-name="([^"]+)"/g)].map((m) => m[1]);
  const seenArtists = new Set(readBatch());
  assert.equal(seenArtists.size, 8);
  let prevBatch = [...seenArtists];
  for (let i = 0; i < 17; i++) {
    t.refreshPopularArtists();
    const batch = readBatch();
    assert.equal(batch.length, 8);
    for (const name of batch) {
      assert.equal(seenArtists.has(name), false, `unexpected repeat before full deck: ${name}`);
      seenArtists.add(name);
    }
    prevBatch = batch;
  }
  assert.equal(seenArtists.size, 144);
  // Crossing deck wrap-around still avoids repeating any artist from the just-replaced batch
  for (let i = 0; i < 3; i++) {
    t.refreshPopularArtists();
    const batch = readBatch();
    assert.equal(batch.length, 8);
    for (const name of batch) {
      assert.equal(prevBatch.includes(name), false, `back-to-back repeat on wrap: ${name}`);
    }
    prevBatch = batch;
  }
});

test('stats modal summarizes active filter, all Classic filters combined, and Daily history', () => {
  const storage = new Map();
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 2, total: 8, best: 5, perfect: 1, dist: [0, 0, 0, 1, 0, 1] }));
  storage.set('tl:stats:gl:rock:y10', JSON.stringify({ runs: 1, total: 3, best: 3, perfect: 0, dist: [0, 0, 0, 1, 0, 0] }));

  const { t, nodes, storage: store, ctx, tabNodes } = setupGame({ storage });
  const day2 = ctx.window.DailyGame.day();
  const day1 = ctx.window.DailyGame.previous(day2);
  const s1 = ctx.window.DailyGame.plan(ctx.window.DAILY_POOL_V1, day1)[0];
  const s2 = ctx.window.DailyGame.plan(ctx.window.DAILY_POOL_V1, day2)[0];

  store.set('tl:daily:completed', JSON.stringify([day1, day2]));
  store.set('tl:daily:v2:' + day1, JSON.stringify({
    stage: 0, runDone: true, stages: [{ slug: t.slug(s1), guesses: [{ t: 'wrong' }, { t: 'right' }], done: true, won: true }]
  }));
  store.set('tl:daily:v2:' + day2, JSON.stringify({
    stage: 0, runDone: true, stages: [{ slug: t.slug(s2), guesses: [{ t: 'right' }], done: true, won: true }]
  }));

  // Tab 1 (default): overall Classic (This filter tab removed in Wave 76)
  t.UI.stats();
  assert.equal(tabNodes[0].getAttribute('aria-pressed'), 'true');
  assert.match(nodes.get('#statScope').textContent, /2 presets/);
  assert.match(nodes.get('#statgrid').innerHTML, />3<\/b><small>runs<\/small>/);
  assert.equal(nodes.get('#reset').hidden, true);

  // Tab 2: Daily
  t.UI.stats('daily');
  assert.equal(tabNodes[1].getAttribute('aria-pressed'), 'true');
  assert.match(nodes.get('#statgrid').innerHTML, />2<\/b><small>played<\/small>/);
  assert.match(nodes.get('#statgrid').innerHTML, />2<\/b><small>wins<\/small>/);
  assert.match(nodes.get('#statgrid').innerHTML, />2<\/b><small>streak<\/small>/);
  assert.match(nodes.get('#dist').innerHTML, /0\.1s/);
  assert.equal(nodes.get('#reset').hidden, true);
});

test('lobby keeps Continue without a New game reset button to prevent mid-run stat cherry-picking', () => {
  const { t, nodes } = setupGame();
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /id="newGameBtn"/);

  t.S.stages = [];
  t.S.guesses = [];
  t.S.runDone = false;
  t.UI.refreshLobby();
  assert.equal(nodes.get('#start').textContent, 'Start');

  t.S.stages = [{ slug: 'x', guesses: [{ t: 'right' }], done: true, won: true }];
  t.UI.refreshLobby();
  assert.equal(nodes.get('#start').textContent, 'Continue');

  t.S.runDone = true;
  t.UI.refreshLobby();
  assert.equal(nodes.get('#start').textContent, 'See result');
});

test('song win streak increments on wins, shows in game/result/stats, and resets cleanly on loss', () => {
  const storage = new Map();
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 1, total: 3, best: 3, perfect: 0, dist: [0, 0, 0, 1, 0, 0] }));
  const { t, nodes } = setupGame({ storage });

  t.UI.streak();
  assert.equal(nodes.get('#songStreak').hidden, true);

  for (let i = 1; i <= 3; i++) {
    t.S.song = t.ALL[i - 1];
    t.S.meta = t.ALL[i - 1];
    t.S.guesses = [{ t: 'right', title: t.ALL[i - 1].title, artist: t.ALL[i - 1].artist, slug: t.ALL[i - 1].slug }];
    t.finish(true);
    t.UI.result();
    assert.equal(nodes.get('#songStreak').hidden, false);
    assert.match(nodes.get('#songStreak').textContent, new RegExp(String(i)));
    assert.equal(nodes.get('#streakNote').hidden, false);
    assert.match(nodes.get('#streakNote').textContent, new RegExp(i + ' song streak'));
  }
  assert.equal(nodes.get('#songStreak').classList.contains('hot'), true);
  assert.match(nodes.get('#streakNote').textContent, /New best!/);

  t.UI.stats('overall');
  assert.match(nodes.get('#statScope').textContent, /Best song streak 3/);

  // Losing resets current streak cleanly while preserving best
  t.S.song = t.ALL[3];
  t.S.meta = t.ALL[3];
  t.S.guesses = [{ t: 'skip' }, { t: 'skip' }, { t: 'skip' }, { t: 'skip' }, { t: 'skip' }];
  t.finish(false);
  t.UI.result();
  assert.equal(nodes.get('#songStreak').hidden, true);
  assert.equal(nodes.get('#streakNote').hidden, true);
  assert.deepEqual({ ...t.songStreak() }, { current: 0, best: 3 });

  // Custom Game uses its own separate streak (tl:custom:streak), isolated from Classic
  t.S.custom = { id: '278873078', label: 'Bruno Mars', songs: t.ALL.slice(0, 5) };
  t.UI.streak();
  assert.equal(nodes.get('#songStreak').hidden, true);
  t.S.song = t.ALL[0];
  t.S.meta = t.ALL[0];
  t.S.guesses = [{ t: 'right', title: t.ALL[0].title, artist: t.ALL[0].artist, slug: t.ALL[0].slug }];
  t.finish(true);
  t.UI.result();
  assert.equal(nodes.get('#songStreak').hidden, false);
  assert.match(nodes.get('#songStreak').textContent, /1/);
  assert.match(nodes.get('#streakNote').textContent, /1 custom streak/);
  assert.deepEqual({ ...t.songStreak('classic') }, { current: 0, best: 3 });
  assert.deepEqual({ ...t.songStreak('custom') }, { current: 1, best: 1 });

  // Daily keeps per-song streak separate too (Daily uses its own calendar streak)
  t.S.custom = null;
  t.S.daily = { day: '2026-11-17', songs: [t.ALL[0]] };
  t.UI.streak();
  assert.equal(nodes.get('#songStreak').hidden, true);
  t.S.daily = null;

  // Multi-tier Classic pool (e.g. Expert [3,4]) samples fairly across tiers instead of flooding by bucket size
  t.S.custom = null; t.S.daily = null; t.S.challenge = null;
  const heavyT4 = [
    { slug: 't3', title: 'Hit', artist: 'A', tier: 3 },
    ...Array.from({ length: 40 }, (_, i) => ({ slug: 't4-' + i, title: 'Cut ' + i, artist: 'A', tier: 4 }))
  ];
  t.S.pool = heavyT4;
  t.S.stages = [];
  let t3Count = 0;
  for (let i = 0; i < 200; i++) {
    if (t.pickSong(0).tier === 3) t3Count++;
  }
  assert.ok(t3Count >= 28, 'expected stratified Tier 3 picks >= 28 out of 200, got ' + t3Count);
});

test('Wave 12 polish: Other genre button, artistClear, Surprise me, and text-only Challenge share work cleanly', async () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.match(html, /data-guide-genre="lain"/);
  assert.match(html, /id="artistClear"/);
  assert.doesNotMatch(html, /id="trackBars"/);
  assert.match(html, /id="share"[^>]*>[\s\S]*?Challenge your friend\s*<\/button>/);
  assert.doesNotMatch(html, /src="result-image\.js"/);
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.doesNotMatch(appCode, /ResultImage|prepareResultImage/);
  assert.match(appCode, /\$\('#share'\)\.onclick\s*=\s*\(\)\s*=>\s*salin\(challengeUrlForRun\(\),\s*'result_copy'\)/);

  const fetched = [];
  const sampleTracks = Array.from({ length: 6 }, (_, i) => ({
    wrapperType: 'track',
    kind: 'song',
    trackId: 8000 + i,
    artistId: 136975,
    artistName: 'Taylor Swift',
    trackName: 'Song ' + (i + 1),
    collectionName: 'Studio Album',
    previewUrl: 'https://example.com/' + i + '.m4a',
    releaseDate: '2020-01-01',
    trackTimeMillis: 210000
  }));

  const storage = new Map();
  storage.set('tl:custom:recent', JSON.stringify([{ id: '136975', name: 'Taylor Swift' }]));

  const { t, nodes, ctx } = setupGame({
    storage,
    fetch: async (url) => {
      fetched.push(url);
      return {
        ok: true,
        status: 200,
        json: async () => ({
          results: [{ wrapperType: 'artist', artistId: 999999, artistName: 'Mock Artist' }, ...sampleTracks.map((x, idx) => ({ ...x, artistId: 999999, artistName: 'Mock Artist', trackName: 'Hit ' + idx }))]
        }),
        text: async () => '{}'
      };
    }
  });

  t.UI.buildControls();
  ctx.document.querySelector('#artistQ').value = 'taylor';
  t.openCustom();
  assert.equal(nodes.get('#artistQ').value, '');
  assert.equal(nodes.get('#artistClear').hidden, true);
  const quickHtml = nodes.get('#customQuick').innerHTML;
  assert.match(quickHtml, /custom-quick-actions/);
  assert.match(quickHtml, /id="surprisePopularArtist"/);
  assert.match(quickHtml, /id="refreshPopularArtists"/);

  await t.surprisePopularArtist();
  assert.equal(fetched.length, 1);
  assert.doesNotMatch(fetched[0], /id=136975\b/);

  assert.match(html, /class="classic-section"[\s\S]*id="classicTabs"[\s\S]*id="classicFiltersPanel"[\s\S]*id="classicArtistPanel"[\s\S]*id="openCustom"/);
  assert.match(html, /class="duel-card-wide"[^>]*id="openDuel"/);
  assert.match(html, /class="arena-grid"[\s\S]*class="track spot-track"[\s\S]*id="trackLimitPin"[\s\S]*id="trackLimitTag"[\s\S]*class="spot-play-wrap"[\s\S]*id="trySlots"/);
  assert.match(html, /class="reveal-grid"[\s\S]*class="reveal-disc"[\s\S]*class="reveal-foot"/);
  assert.match(html, /id="runFan"[\s\S]*class="runlist run-shelf"[\s\S]*id="duelFan"[\s\S]*class="runlist duel-runlist run-shelf"/);
  assert.match(html, /id="customModal"[\s\S]*class="search-ico"[\s\S]*id="artistQ"/);
  assert.match(html, /id="challengeIntro"[\s\S]*class="challenge-card"[\s\S]*id="acceptChallenge"/);
  assert.match(fs.readFileSync(path.join(root, 'layout.css'), 'utf8'), /color-scheme:dark[\s\S]*::-webkit-scrollbar[\s\S]*#duel \.duel-metric[\s\S]*\.sheet:not\(\.run-sheet\)[\s\S]*\.run-playbtn/);
  assert.match(fs.readFileSync(path.join(root, 'layout.css'), 'utf8'), /\.reveal-disc::before[\s\S]*animation:spin[\s\S]*\.reveal-sleeve:has\(\[data-playing="1"\]\) \.reveal-disc::before\{animation-play-state:running\}/);
  assert.match(html, /<h1 class="logo">Tune<span>Up<\/span><\/h1>/);
  assert.match(fs.readFileSync(path.join(root, 'sw.js'), 'utf8'), /fonts\/Unbounded-Bold\.woff2/);
});

test('Play button centering CSS, viewport cleanup, and #duel challenge intro work cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'layout.css'), 'utf8');
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const swCode = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');

  assert.doesNotMatch(html, /user-scalable=no/i);
  assert.match(html, /id="challengeKicker"/);
  assert.match(html, /id="challengeTitle"/);
  assert.equal(fs.existsSync(path.join(root, 'arcade.css')), false);
  assert.doesNotMatch(appCode, /Guess The Song/);
  assert.doesNotMatch(swCode, /Guess The Song/);

  assert.match(css, /\.spot-track \.track-rail\{[\s\S]*height:20px;border-radius:999px/);
  assert.match(css, /\.track-caret\{[\s\S]*border-bottom:5\.5px solid var\(--acc\)/);
  assert.match(css, /\.vinyl-card \.playbtn\{[\s\S]*width:112px;height:112px/);
  assert.match(css, /@media\(max-width:680px\)[\s\S]*\.vinyl-card\{[^}]*flex-direction:column;align-items:center/);
  assert.match(css, /@media\(max-width:680px\)[\s\S]*\.vinyl-card \.playbtn\{width:84px;height:84px\}/);
  assert.match(css, /\.challenge-kicker\[data-mode="duel"\]/);

  const duelHarness = setupGame();
  duelHarness.ctx.window.ReleaseDuel = require('../duel.js');
  duelHarness.ctx.location.hash = '#duel=1.y.2.1001-1002-1003';
  const shown = duelHarness.t.showIncomingChallenge();
  assert.equal(shown, true);
  assert.equal(duelHarness.nodes.get('#challengeIntro').hidden, false);
  assert.equal(duelHarness.nodes.get('#challengeKicker').dataset.mode, 'duel');
  assert.equal(duelHarness.nodes.get('#challengeKicker').textContent, 'Music Duel · Release Year');
  assert.equal(duelHarness.nodes.get('#challengeTitle').textContent, 'Friend duel');
  assert.equal(duelHarness.nodes.get('#acceptChallenge').textContent, 'Accept duel');
  assert.match(duelHarness.nodes.get('#challengeMessage').textContent, /scored 2 in Release Year Duel/);

  duelHarness.ctx.location.hash = '#duel=1.s.1.99999';
  assert.equal(duelHarness.t.showIncomingChallenge(), true);
  assert.equal(duelHarness.nodes.get('#acceptChallenge').hidden, true);
  assert.match(duelHarness.nodes.get('#challengeMessage').textContent, /invalid or uses an unsupported version/i);
});

test('Duel target pill, Duel stats tab, Space preview key, and duel summary score spacing work cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'layout.css'), 'utf8');
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

  assert.match(html, /id="duelTarget" hidden/);
  assert.match(html, /data-tab="duel"/);
  assert.match(html, /id="duelLobbySub"/);
  assert.match(html, /id="artBgDuel"/);
  assert.match(html, /id="duelShare"[^>]*>[\s\S]*?Challenge your friend\s*<\/button>/);
  assert.match(html, /<summary>Can I challenge a friend\?<\/summary>/);
  assert.match(css, /#duelModal \.runscore\{gap:\.5rem\}/);
  assert.match(css, /#duelTarget\[data-passed="1"\]/);
  assert.match(css, /\.sheet\.run-sheet:has\(li\.is-playing\) \.fan-disc::before\{animation-play-state:running\}/);
  assert.match(appCode, /if \(inDuel\(\)\)[\s\S]*e\.code === 'Space'/);
  assert.match(appCode, /inDuelMode \? 'Mode: Music Duel'/);

  const storage = new Map([
    ['tl:duel:streams:best', '9'],
    ['tl:duel:best', '5'],
    ['tl:duel:stats', JSON.stringify({ runs: 4, streamsBest: 7, yearBest: 5 })]
  ]);
  const { t, nodes, tabNodes } = setupGame({ storage });
  t.UI.refreshLobby();
  assert.equal(nodes.get('#duelLobbySub').textContent, 'Spotify streams & release year · Best 9');
  t.UI.stats('duel');
  assert.equal(tabNodes[2].getAttribute('aria-pressed'), 'true');
  assert.match(nodes.get('#statScope').textContent, /Spotify Streams & Release Year/);
  assert.match(nodes.get('#statgrid').innerHTML, /<b>9<\/b><small>streams best<\/small>/);
  assert.match(nodes.get('#statgrid').innerHTML, /<b>5<\/b><small>year best<\/small>/);
  assert.match(nodes.get('#statgrid').innerHTML, /<b>9<\/b><small>best streak<\/small>/);
  assert.match(nodes.get('#statgrid').innerHTML, /<b>4<\/b><small>duels<\/small>/);
  assert.match(nodes.get('#dist').innerHTML, /Streams[\s\S]*9[\s\S]*Year[\s\S]*5/);
  assert.equal(nodes.get('#reset').hidden, true);
});

test('Artist Detective lobby card, arena DOM, and #artist= challenge intro work cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'layout.css'), 'utf8');
  const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

  assert.match(html, /class="arcade-row"[\s\S]*id="openDuel"[\s\S]*id="openArtistGame"/);
  assert.match(html, /id="artistGame"[\s\S]*id="agQ"[\s\S]*id="agGiveUp"[\s\S]*id="agResultBanner"[\s\S]*id="agBoard"/);
  assert.match(html, /data-tab="artist"/);
  assert.match(html, /About the game[\s\S]*Artist Detective/);
  assert.doesNotMatch(html, /id="agTabs"|id="agAudioHint"/);
  assert.match(html, /id="agDailyMeta"/);
  assert.match(html, /src="artist-game\.js"/);
  assert.match(sw, /'\.\/artist-game\.js'/);
  assert.match(sw, /cache:\s*'no-cache'/);
  assert.doesNotMatch(sw, /c\.put|caches\.match/);
  assert.match(css, /#lobby \.arcade-row/);
  assert.match(css, /\.challenge-kicker\[data-mode="artist"\]/);
  assert.match(appCode, /preloadTargetHit\(ag\.target\)/);
  assert.match(appCode, /playArtistTrack\(ag\.target\.topSong,\s*'hit',\s*true\)/);
  assert.match(appCode, /ag\.pausedAt\s*=\s*agAudio\.currentTime/);
  assert.match(appCode, /summaryPos\.set\(prevKey,\s*summaryAudio\.currentTime\)/);
  assert.match(appCode, /if \(inArtist\(\)\)/);
  assert.match(appCode, /\$\('#agDD'\)\.addEventListener\('mousedown'/);

  const storage = new Map([
    ['tl:artist:stats', JSON.stringify({ played: 8, won: 6, current: 2, best: 4, dist: [1, 2, 1, 1, 1, 0, 0, 0, 0, 0, 2] })]
  ]);
  const harness = setupGame({ storage });
  harness.ctx.window.ArtistDetective = require('../artist-game.js');
  harness.t.UI.refreshLobby();
  assert.equal(harness.nodes.get('#artistLobbySub').textContent, '6 clues · Best streak 4');

  harness.t.UI.stats('artist');
  assert.equal(harness.tabNodes[3].getAttribute('aria-pressed'), 'true');
  assert.match(harness.nodes.get('#statScope').textContent, /Artist Detective · Top 530 roster/);
  assert.match(harness.nodes.get('#statgrid').innerHTML, /<b>8<\/b><small>played<\/small>/);
  assert.match(harness.nodes.get('#statgrid').innerHTML, /<b>6<\/b><small>solved<\/small>/);
  assert.match(harness.nodes.get('#statgrid').innerHTML, /<b>2<\/b><small>streak<\/small>/);
  assert.match(harness.nodes.get('#statgrid').innerHTML, /<b>4<\/b><small>best<\/small>/);
  assert.match(harness.nodes.get('#dist').innerHTML, /1–2[\s\S]*3[\s\S]*Miss[\s\S]*2/);
  assert.equal(harness.nodes.get('#reset').hidden, true);

  harness.ctx.location.hash = '#artist=1.the-weeknd.3';
  assert.equal(harness.t.showIncomingChallenge(), true);
  assert.equal(harness.nodes.get('#challengeIntro').hidden, false);
  assert.equal(harness.nodes.get('#challengeKicker').dataset.mode, 'artist');
  assert.equal(harness.nodes.get('#challengeTitle').textContent, 'Mystery artist challenge');
  assert.match(harness.nodes.get('#challengeMessage').textContent, /solved this Mystery Artist in 3 tries/);
});


test('Wave 35: #agPlaySongBtn removed, Auto-Play on Skip + SFX, TuneUpCard score card, and deep-link routing work cleanly', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const swCode = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
  const TuneUpCard = require('../score-card.js');

  assert.doesNotMatch(html, /id="agPlaySongBtn"/);
  assert.match(html, /id="share"/);
  assert.match(html, /id="duelShare"/);
  assert.doesNotMatch(html, /src="score-card\.js"/);
  assert.doesNotMatch(swCode, /'\.\/score-card\.js'/);
  assert.match(appCode, /function playSfx\(kind\)/);
  assert.match(appCode, /function applyDeepLink\(\)/);
  assert.match(appCode, /if \(!playing && !playPending && S\.meta && S\.meta\.preview && typeof audio\.play === 'function'\)[\s\S]*playClip\(\)/);
  const stylesCss = fs.readFileSync(path.join(root, 'styles.css'), 'utf8');
  const layoutCss = fs.readFileSync(path.join(root, 'layout.css'), 'utf8');
  assert.match(stylesCss, /html,body\{[^}]*overflow-x:clip/);
  assert.match(stylesCss, /\.modal\{[^}]*overflow:hidden/);
  assert.match(stylesCss, /\.artbg\{[^}]*position:absolute/);
  assert.match(layoutCss, /\.track-bar-row\{[^}]*overflow:hidden/);
  assert.match(layoutCss, /#game #q,#agQ,#artistQ\{font-size:16px\}/);

  const runModel = TuneUpCard.buildCardData({
    kind: 'run',
    mode: 'regular',
    stages: [
      { done: true, won: true, guesses: [{ t: 'right', title: 'Secret Song' }] },
      { done: true, won: false, guesses: [{ t: 'skip' }, { t: 'wrong' }, { t: 'near' }, { t: 'wrong' }, { t: 'skip' }] }
    ],
    ladder: [0.1, 0.5, 2, 8, 15],
    subtitle: 'Pop · 2010s',
    url: 'https://tuneup.my.id/'
  });
  assert.equal(runModel.kicker, 'CLASSIC RUN');
  assert.equal(runModel.scoreMain, '1');
  assert.equal(runModel.scoreSub, '/ 5');
  assert.equal(runModel.rows[0].result, '0.1s');
  assert.equal(runModel.rows[1].result, 'Missed');
  assert.ok(!JSON.stringify(runModel).includes('Secret Song'));

  const duelModel = TuneUpCard.buildCardData({
    kind: 'duel',
    deck: 'streams',
    score: 7,
    best: 9,
    history: [{ won: true }, { won: true }, { won: false }],
    url: 'https://tuneup.my.id/'
  });
  assert.equal(duelModel.kicker, 'MUSIC DUEL · SPOTIFY STREAMS');
  assert.equal(duelModel.scoreMain, '7');
  assert.deepEqual(duelModel.history, [true, true, false]);
  assert.equal(duelModel.host, 'tuneup.my.id');
});

test('Wave 77 multi-select genre & era filters combine pools, format labels, collapse to all, and aggregate into All Classic stats', () => {
  const songs = [
    ['Track Pop 00s', 'A1', 1, 'gl', 'pop', 2005, '', 2001],
    ['Track Rock 10s', 'A2', 1, 'gl', 'rock', 2014, '', 2002],
    ['Track Indie 20s', 'A3', 1, 'gl', 'indie', 2022, '', 2003],
    ['Track HipHop 90s', 'A4', 1, 'gl', 'hiphop', 1996, '', 2004],
    ['Track Pop 20s', 'A5', 1, 'gl', 'pop', 2023, '', 2005]
  ];
  const storage = new Map([
    ['tl:stats:gl:pop,rock:y00,y10', JSON.stringify({ runs: 2, total: 9, best: 5, perfect: 1, dist: [0, 0, 0, 0, 1, 1] })]
  ]);
  const { t } = setupGame({ songs, storage });

  assert.equal(t.toggleMulti('all', 'rock', t.GENRE_KEYS), 'rock');
  assert.equal(t.toggleMulti('rock', 'pop', t.GENRE_KEYS), 'pop,rock');
  assert.equal(t.toggleMulti('pop,rock', 'indie', t.GENRE_KEYS), 'pop,rock,indie');
  assert.equal(t.toggleMulti('pop', 'pop', t.GENRE_KEYS), 'all');
  assert.equal(t.normalizeMulti(t.GENRE_KEYS, t.GENRE_KEYS), 'all');
  assert.equal(t.formatMulti('pop,rock,indie', t.GENRE_KEYS, t.genreLabel, 2), 'Pop, Rock +1');

  t.S.genre = 'pop,rock';
  t.S.era = 'y00,y10';
  const matched = Array.from(t.filtered(), (s) => s.title);
  assert.deepEqual(matched, ['Track Pop 00s', 'Track Rock 10s']);

  const agg = t.allClassicStats();
  assert.equal(agg.runs, 2);
  assert.equal(agg.perfect, 1);
});

test('Wave 132/138 Classic mode hydrates lazy DUEL_STREAMS_V1, filters holiday tracks, and spans Easy mega-hits to full Tier 5 Impossible catalog', () => {
  const songs = [
    ['Mistletoe and Holly', 'Frank Sinatra', 4, 'gl', 'pop', 1957, '', 9001],
    ['Santa Baby', 'Ariana Grande', 4, 'gl', 'pop', 2013, '', 9002],
    ...Array.from({ length: 14 }, (_, i) => [`Mega Hit ${i}`, `Star ${i}`, 1, 'gl', 'pop', 2020, '', 1000 + i]),
    ...Array.from({ length: 14 }, (_, i) => [`Mid Tier1 ${i}`, `Mid ${i}`, 1, 'gl', 'pop', 2015, '', 2000 + i]),
    ...Array.from({ length: 14 }, (_, i) => [`Deep Cut ${i}`, `Deep ${i}`, 4, 'gl', 'pop', 2018, '', 4000 + i]),
    ...Array.from({ length: 14 }, (_, i) => [`Tier5 Cut ${i}`, `Vault ${i}`, 5, 'gl', 'pop', 2012, '', 5000 + i])
  ];
  const { t, ctx } = setupGame({ songs });
  t.S.genre = 'all';
  t.S.era = 'all';
  const filtTitles = Array.from(t.filtered(), (s) => s.title);
  assert.ok(!filtTitles.includes('Mistletoe and Holly'), 'default Classic should filter seasonal Christmas songs');
  assert.ok(!filtTitles.includes('Santa Baby'), 'default Classic should filter Santa Baby');

  // Call pickSong BEFORE DUEL_STREAMS_V1 arrives (must NOT permanently cache empty streamMap!)
  t.S.stage = 0;
  t.S.pool = Array.from(t.filtered()).filter((s) => s.tier === 1);
  t.S.stages = [];
  assert.ok(t.pickSong(0));

  // Now simulate lazy-loaded DUEL_STREAMS_V1 arriving
  ctx.window.DUEL_STREAMS_V1 = {
    items: [
      ...Array.from({ length: 14 }, (_, i) => [1000 + i, 2600000000]), // >= 750M (Easy)
      ...Array.from({ length: 14 }, (_, i) => [2000 + i, 500000000]),  // < 750M (Medium)
      ...Array.from({ length: 14 }, (_, i) => [4000 + i, 250000000])   // 0..300M (Impossible)
      // Tier 5 (5000..5013) intentionally unstreamed -> included in Impossible!
    ]
  };
  for (let i = 0; i < 40; i++) {
    const p = t.pickSong(0);
    assert.match(p.title, /^Mega Hit /, `Stage 1 Easy should pick >=750M mega-hits, got ${p.title}`);
  }
  t.S.stage = 4;
  t.S.pool = Array.from(t.filtered()).filter((s) => s.tier === 4 || s.tier === 5);
  let sawTier5 = false;
  for (let i = 0; i < 60; i++) {
    const p = t.pickSong(0);
    assert.match(p.title, /^(Deep Cut |Tier5 Cut )/, `Stage 5 Impossible should include Tier 4-5 catalog tracks, got ${p.title}`);
    if (/^Tier5 Cut /.test(p.title)) sawTier5 = true;
  }
  assert.ok(sawTier5, 'Stage 5 Impossible must actively draw from unstreamed Tier 5 deep-cut catalog');
});

test('Wave 139 Classic mode enforces English-only across all filters and expands Easy-Expert pools', () => {
  const realCtx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'), realCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'duel-streams-v1.js'), 'utf8'), realCtx);

  const { t, ctx } = setupGame({ songs: realCtx.window.SONGS });
  ctx.window.DUEL_STREAMS_V1 = realCtx.window.DUEL_STREAMS_V1;

  for (const genre of ['all', 'pop', 'lain']) {
    t.S.genre = genre;
    t.S.era = 'all';
    const list = t.filtered();
    const has = (artist, title) => list.some((s) => s.artist === artist && s.title === title);
    // Non-English tracks across Spanish, K-pop, J-pop, Hindi, French, German, Italian must NEVER appear in Classic
    for (const [artist, title] of [
      ['Bad Bunny', 'NUEVAYoL'],
      ['Karol G', 'PROVENZA'],
      ['BTS', 'Boy With Luv (feat. Halsey)'],
      ['BLACKPINK', 'How You Like That'],
      ['NewJeans', 'OMG'],
      ['YOASOBI', 'Idol'],
      ['Fujii Kaze', 'Shinunoga E-Wa'],
      ['Arijit Singh', 'Tum Hi Ho (From "Aashiqui 2")'],
      ['Rammstein', 'Du hast'],
      ['Edith Piaf', 'La Vie en Rose'],
      ['Shakira', 'Chantaje (feat. Maluma)'],
      ['Enrique Iglesias', 'Bailando (feat. Sean Paul, Descemer Bueno & Gente de Zona)'],
      ['Kali Uchis', 'telepatía'],
      ['Måneskin', 'ZITTI E BUONI'],
      ['Celine Dion', 'Pour que tu m’aimes encore'],
      ['DJ Snake', 'Taki Taki (feat. Selena Gomez, Ozuna & Cardi B)'],
      ['Drake', 'Gently (feat. Bad Bunny)']
    ]) {
      assert.equal(has(artist, title), false, `non-English leak in genre=${genre}: ${artist} - ${title}`);
    }
  }

  // Pure English hits (including verified English singles by bilingual/K-pop acts) stay in Classic
  t.S.genre = 'all';
  t.S.era = 'all';
  const allEng = t.filtered();
  assert.ok(allEng.length >= 30500, `expected >= 30500 pure-English Classic tracks, got ${allEng.length}`);
  for (const [artist, title] of [
    ['BTS', 'Dynamite'],
    ['Jung Kook', 'Seven'],
    ['Shakira', "Hips Don't Lie"],
    ['Enrique Iglesias', 'Hero'],
    ['Måneskin', "Beggin'"],
    ['The Marías', 'No One Noticed'],
    ['wave to earth', 'seasons'],
    ['Camila Cabello', 'Señorita'],
    ['Coldplay', 'Viva La Vida']
  ]) {
    assert.equal(allEng.some((s) => s.artist === artist && s.title === title), true, `missing English hit: ${artist} - ${title}`);
  }

  // Verify expanded stage pools & 0 non-English picks across 250 simulated picks (50 per stage)
  assert.ok(t.computePoolForStage(0).pool.length >= 1800, 'Easy stage pool should cover expanded T1-2 English pool');
  assert.ok(t.computePoolForStage(1).pool.length >= 2800, 'Medium stage pool should cover expanded T1-3 English pool');
  for (let st = 0; st < 5; st++) {
    t.S.stage = st;
    t.S.stages = [];
    t.S.pool = t.computePoolForStage(st).pool;
    for (let i = 0; i < 50; i++) {
      const p = t.pickSong(0);
      assert.ok(p && t.isClassicEnglishSong(p), `stage ${st} picked non-English song: ${p && p.artist} - ${p && p.title}`);
    }
  }
});

test('Wave 140/142 polish: English-only Daily pool, fair Classic curve, silent preview skips, and .ag-* internal cleanup', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const css = fs.readFileSync(path.join(root, 'layout.css'), 'utf8');
  const appCode = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  assert.doesNotMatch(html, /spotle-/);
  assert.doesNotMatch(css, /spotle-/);
  assert.doesNotMatch(appCode, /spotle-/);
  assert.doesNotMatch(html, /id="classicFocusSeg"/);

  const realCtx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'), realCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'daily-pool-v1.js'), 'utf8'), realCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'duel-streams-v1.js'), 'utf8'), realCtx);

  const { t, ctx } = setupGame({ songs: realCtx.window.SONGS });
  ctx.window.DUEL_STREAMS_V1 = realCtx.window.DUEL_STREAMS_V1;

  // All 365 Daily Song rows must be pure English & non-holiday
  assert.equal(realCtx.window.DAILY_POOL_V1.length, 365);
  for (const row of realCtx.window.DAILY_POOL_V1) {
    assert.equal(t.isClassicEnglishSong({ title: row[0], artist: row[1] }), true, `Daily pool non-English leak: ${row[1]} - ${row[0]}`);
  }

  // Fair Classic Hard stage (stage 2) stays inside recognizable hits without unstreamed Tier-5 bloat or silent-intro skips
  t.S.genre = 'all';
  t.S.era = 'all';
  t.S.stage = 2;
  t.S.stages = [];
  t.S.pool = t.computePoolForStage(2).pool;
  const stMap = new Map(realCtx.window.DUEL_STREAMS_V1.items.map(([id, st]) => [String(id), st]));
  for (let i = 0; i < 40; i++) {
    const p = t.pickSong(0);
    const st = stMap.get(String(p.trackId)) || 0;
    assert.ok(p.tier <= 3 || st >= 280000000, `Classic Hard must stay inside recognizable hits, got ${p.artist} - ${p.title} (T${p.tier}, ${st})`);
    assert.ok(!['1440892167', '1754219314', '1694794945', '1065973980', '1433828082', '1572046440', '1754024626', '1582691808'].includes(String(p.trackId)));
  }
});

test('Wave 143 Classic Option 1 + Option 2: sharper hits curve, 65/35 Impossible split, and invisible adaptive difficulty', () => {
  const realCtx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'), realCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'duel-streams-v1.js'), 'utf8'), realCtx);

  const { t, ctx, storage } = setupGame({ songs: realCtx.window.SONGS });
  ctx.window.DUEL_STREAMS_V1 = realCtx.window.DUEL_STREAMS_V1;
  const stMap = new Map(realCtx.window.DUEL_STREAMS_V1.items.map(([id, st]) => [String(id), st]));

  // 1. Brand-new player gets welcoming baseline
  t.S.genre = 'all';
  t.S.era = 'all';
  t.S.stages = [];
  const freshProf = t.getClassicAdaptiveProfile();
  assert.ok(freshProf.skill < 0, 'brand-new player should start with welcoming skill bias');
  assert.ok(freshProf.t5Chance >= 0.25 && freshProf.t5Chance <= 0.35, `unexpected fresh t5Chance: ${freshProf.t5Chance}`);

  // 2. Struggling player (low avg + lost Stage 1) gets gentler hits bias & lower Stage 5 T5 deep-cut rate
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 5, total: 8, best: 2, perfect: 0, dist: [0, 2, 3, 0, 0, 0] }));
  t.S.stages = [{ done: true, won: false, slug: 'x', title: 'X', artist: 'Y' }];
  const lowProf = t.getClassicAdaptiveProfile();
  assert.ok(lowProf.skill <= -0.8, `expected struggling skill <= -0.8, got ${lowProf.skill}`);
  assert.ok(lowProf.expDelta >= 0.6, `expected steeper hit bias for struggling player, got ${lowProf.expDelta}`);
  assert.ok(lowProf.floorMult >= 1.15, `expected soft floor nudge for struggling player, got ${lowProf.floorMult}`);
  assert.ok(lowProf.t5Chance <= 0.20, `expected <=20% Stage 5 T5 share when struggling, got ${lowProf.t5Chance}`);

  // 3. Veteran on 4/4 hot streak gets broader variety & true Stage 5 T5 boss rate (~55%)
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 10, total: 46, best: 5, perfect: 6, dist: [0, 0, 0, 0, 4, 6] }));
  storage.set('tl:streak:classic', JSON.stringify({ current: 9, best: 12 }));
  t.S.stages = Array.from({ length: 4 }, (_, i) => ({ done: true, won: true, slug: 'w' + i, title: 'W' + i, artist: 'A' + i }));
  const proProf = t.getClassicAdaptiveProfile();
  assert.ok(proProf.skill >= 0.9, `expected veteran hot-streak skill >= 0.9, got ${proProf.skill}`);
  assert.ok(proProf.expDelta <= -0.65, `expected wider variety exponent for pro, got ${proProf.expDelta}`);
  assert.ok(proProf.t5Chance >= 0.50, `expected >=50% Stage 5 T5 boss share for hot pro, got ${proProf.t5Chance}`);

  // 4. Monte Carlo on real 33.7k catalog Stage 5: struggling player draws far more streamed hits than obscure T5, while pro draws both
  t.S.stage = 4;
  t.S.pool = t.computePoolForStage(4).pool;

  // Struggling scenario
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 5, total: 7, best: 2, perfect: 0, dist: [0, 3, 2, 0, 0, 0] }));
  storage.set('tl:streak:classic', JSON.stringify({ current: 0, best: 2 }));
  t.S.stages = [
    { done: true, won: false, slug: 's0', title: 'S0', artist: 'A0' },
    { done: true, won: false, slug: 's1', title: 'S1', artist: 'A1' }
  ];
  let lowUnstr = 0;
  for (let i = 0; i < 300; i++) {
    const p = t.pickSong(0);
    if (!stMap.get(String(p.trackId))) lowUnstr++;
  }
  assert.ok(lowUnstr >= 15 && lowUnstr <= 95, `struggling Stage 5 should draw ~15% T5 deep cuts (expected 15..95/300), got ${lowUnstr}`);

  // Hot-streak veteran scenario
  storage.set('tl:stats:gl:all:all', JSON.stringify({ runs: 10, total: 46, best: 5, perfect: 6, dist: [0, 0, 0, 0, 4, 6] }));
  storage.set('tl:streak:classic', JSON.stringify({ current: 9, best: 12 }));
  t.S.stages = Array.from({ length: 4 }, (_, i) => ({ done: true, won: true, slug: 'w' + i, title: 'W' + i, artist: 'A' + i }));
  let proUnstr = 0;
  for (let i = 0; i < 300; i++) {
    const p = t.pickSong(0);
    if (!stMap.get(String(p.trackId))) proUnstr++;
  }
  assert.ok(proUnstr >= 115 && proUnstr <= 215, `hot-streak Stage 5 should draw ~55% T5 deep cuts (expected 115..215/300), got ${proUnstr}`);
  assert.ok(proUnstr > lowUnstr + 40, `pro Stage 5 T5 share (${proUnstr}/300) should clearly exceed struggling share (${lowUnstr}/300)`);
});

test('Wave 149 leave & finish early modal works across Classic (Option A + streak reset), By Artist, all Playlists, and Music Duel', () => {
  const storage = new Map();
  const nodes = new Map();
  const nodeFor = (sel) => {
    if (!nodes.has(sel)) {
      const n = makeNode(sel);
      if (sel.startsWith('#')) n.id = sel.slice(1);
      if (sel.endsWith('Modal')) n.hidden = true;
      nodes.set(sel, n);
    }
    return nodes.get(sel);
  };
  const songs = [
    ['R U Mine?', 'Arctic Monkeys', 2, 'gl', 'rock', 2012, 'https://img/rumine', 1001],
    ['Do I Wanna Know?', 'Arctic Monkeys', 1, 'gl', 'rock', 2013, 'https://img/do', 1002],
    ['505', 'Arctic Monkeys', 1, 'gl', 'rock', 2007, 'https://img/505', 1003],
    ['Mr. Brightside', 'The Killers', 2, 'gl', 'rock', 2003, 'https://img/bright', 1004],
    ['Yellow', 'Coldplay', 1, 'gl', 'rock', 2000, 'https://img/yellow', 1005]
  ];
  const ctx = vm.createContext({
    window: { SONGS: songs, addEventListener: () => {} },
    console, Map, Set, Array, Math, Date, AbortSignal, URL, URLSearchParams,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    cancelAnimationFrame: () => {},
    requestAnimationFrame: () => 0,
    matchMedia: () => ({ matches: true }),
    history: { replaceState: () => {}, pushState: () => {} },
    location: { origin: 'https://tuneup.my.id', pathname: '/', search: '', hash: '' },
    navigator: { clipboard: { writeText: async () => {} } },
    Audio: class extends EventTarget { pause() {} load() {} },
    localStorage: {
      get length() { return storage.size; },
      key: (i) => Array.from(storage.keys())[i] || null,
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: {
      title: 'TuneUp',
      documentElement: { lang: 'en', style: {} },
      createElement: (tag) => makeNode(tag),
      querySelector: (s) => nodeFor(s),
      querySelectorAll: (s) => (s === '.modal' ? ['#leaveRunModal', '#runModal', '#resultModal', '#duelModal'].map(nodeFor) : []),
      addEventListener: () => {},
      body: { dataset: {}, classList: makeNode('body').classList, removeAttribute: () => {} }
    },
    fetch: async () => ({ ok: false, status: 500, text: async () => '{}' })
  });
  ctx.window.document = ctx.document;
  ctx.window.location = ctx.location;
  ctx.window.localStorage = ctx.localStorage;

  vm.runInContext(fs.readFileSync(path.join(root, 'i18n.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'recordings.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'daily-pool-v1.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'daily.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'challenge.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'duel.js'), 'utf8'), ctx);

  // Expose internal state right before closing IIFE (and Music Duel state)
  const fullApp = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const lastIife = fullApp.lastIndexOf('})();');
  const wiredApp = fullApp
    .slice(0, lastIife)
    .replace(
      "const ds = { kind: 'streams',",
      "const ds = globalThis.__w149Ds = { kind: 'streams',"
    ) + '\nglobalThis.__w149={S,ALL,UI,allClassicStats,songStreak,openLeaveModal,dismissModal};})();';
  vm.runInContext(wiredApp, ctx);
  const w = ctx.__w149;
  const ds = ctx.__w149Ds;

  // 1. Fresh Classic Stage 1 with 0 guesses -> Back goes straight to lobby without modal
  w.S.custom = null; w.S.daily = null; w.S.challenge = null; w.S.runChallenge = null;
  w.S.stage = 0; w.S.stages = []; w.S.guesses = []; w.S.done = false; w.S.runDone = false;
  nodeFor('#game').hidden = false;
  nodeFor('#lobby').hidden = true;
  nodeFor('#back').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, true);
  assert.equal(nodeFor('#lobby').hidden, false);

  // 2. Classic Stage 1 with 1 guess (0 finished stages) -> modal opens, Finish & see result hidden
  w.S.stage = 0; w.S.stages = []; w.S.guesses = [{ t: 'skip' }]; w.S.done = false; w.S.runDone = false;
  nodeFor('#game').hidden = false;
  nodeFor('#back').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, false);
  assert.equal(nodeFor('#leaveRunTitle').textContent, 'Leave this run?');
  assert.equal(nodeFor('#leaveRunSummary').textContent, 'Stage 1 of 5 in progress');
  assert.equal(nodeFor('#leaveFinishEarly').hidden, true);
  nodeFor('#leaveKeepPlaying').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, true);

  // 3. Classic mid-run (2/5 stages won, Stage 3 in progress, active streak 4 / best 6):
  //    a) Leave to menu preserves progress AND preserves active Classic song streak
  storage.set('tl:song:streak', JSON.stringify({ current: 4, best: 6 }));
  w.S.stages = [
    { slug: w.ALL[0].slug, trackId: 1001, title: w.ALL[0].title, artist: w.ALL[0].artist, guesses: [{ t: 'right' }], done: true, won: true },
    { slug: w.ALL[1].slug, trackId: 1002, title: w.ALL[1].title, artist: w.ALL[1].artist, guesses: [{ t: 'skip' }, { t: 'right' }], done: true, won: true }
  ];
  w.S.stage = 2;
  w.S.song = w.ALL[2]; // Stage 3 mystery song ('505') — must NEVER leak into run summary
  w.S.guesses = [];
  w.S.done = false;
  w.S.runDone = false;
  nodeFor('#game').hidden = false;
  nodeFor('#back').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, false);
  assert.equal(nodeFor('#leaveRunTitle').textContent, 'Leave this run?');
  assert.equal(nodeFor('#leaveRunSummary').textContent, '2 of 5 stages played · Score 2/2');
  assert.equal(nodeFor('#leaveFinishEarly').hidden, false);

  nodeFor('#leaveConfirmExit').click();
  assert.equal(w.S.runDone, false);
  assert.deepEqual({ ...w.songStreak('classic') }, { current: 4, best: 6 });
  assert.equal(w.allClassicStats().runs, 0);

  //    b) Finish & see result: Option A (unplayed = Not played, no spoiler, no stats pollution) + resets active Classic song streak while preserving best
  nodeFor('#game').hidden = false;
  nodeFor('#back').click();
  nodeFor('#leaveFinishEarly').click();
  assert.equal(w.S.runDone, true);
  assert.equal(nodeFor('#runModal').hidden, false);
  assert.equal(String(nodeFor('#runScore').textContent), '2');
  assert.equal(nodeFor('#runScoreLabel').textContent, '/5 stages');
  assert.equal(nodeFor('#runVerdict').textContent, 'Ended early');
  assert.match(nodeFor('#runModeTag').textContent, /2\/5 played/);
  const listHtml = nodeFor('#runList').innerHTML;
  assert.equal((listHtml.match(/Not played/g) || []).length, 3, 'unplayed stages 3-5 must show as Not played');
  assert.doesNotMatch(listHtml, /\b505\b/, 'unfinished Stage 3 mystery song must not leak into summary');
  assert.equal(w.allClassicStats().runs, 0, 'early-finished Classic run must not pollute All Classic stats');
  assert.deepEqual({ ...w.songStreak('classic') }, { current: 0, best: 6 }, 'active Classic song streak must reset to 0 while preserving best');

  //    c) Closing #runModal after early finish returns cleanly to lobby
  w.dismissModal();
  assert.equal(nodeFor('#runModal').hidden, true);
  assert.equal(nodeFor('#lobby').hidden, false);

  // 4. By Artist (5 songs) shows "Leave this artist?" and Finish & see result renders remaining as Not played
  w.S.custom = { id: 'a1', label: 'Arctic Monkeys', songs: w.ALL.slice(0, 5) };
  w.S.stages = [
    { slug: w.ALL[0].slug, trackId: 1001, title: w.ALL[0].title, artist: w.ALL[0].artist, guesses: [{ t: 'right' }], done: true, won: true }
  ];
  w.S.stage = 1; w.S.song = w.ALL[1]; w.S.guesses = []; w.S.done = false; w.S.runDone = false;
  nodeFor('#game').hidden = false;
  nodeFor('#back').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, false);
  assert.equal(nodeFor('#leaveRunTitle').textContent, 'Leave this artist?');
  assert.equal(nodeFor('#leaveRunSummary').textContent, '1 of 5 songs played · Score 1/1');
  nodeFor('#leaveFinishEarly').click();
  assert.equal(w.S.runDone, true);
  assert.equal(nodeFor('#runModal').hidden, false);
  assert.equal((nodeFor('#runList').innerHTML.match(/Not played/g) || []).length, 4);

  // 5. 5-song Playlist ALSO triggers leave modal (not just >5) and trims cleanly to played songs
  w.S.custom = { kind: 'spotify', id: 'sp1', label: 'Mini Mix', songs: w.ALL.slice(0, 5), rounds: 5, fullRounds: 5 };
  w.S.stages = [
    { slug: w.ALL[0].slug, trackId: 1001, title: w.ALL[0].title, artist: w.ALL[0].artist, guesses: [{ t: 'right' }], done: true, won: true },
    { slug: w.ALL[1].slug, trackId: 1002, title: w.ALL[1].title, artist: w.ALL[1].artist, guesses: [{ t: 'skip' }], done: true, won: false }
  ];
  w.S.stage = 2; w.S.song = w.ALL[2]; w.S.guesses = []; w.S.done = false; w.S.runDone = false;
  nodeFor('#game').hidden = false;
  nodeFor('#back').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, false);
  assert.equal(nodeFor('#leaveRunTitle').textContent, 'Leave this playlist?');
  assert.equal(nodeFor('#leaveRunSummary').textContent, '2 of 5 songs played · Score 1/2');
  nodeFor('#leaveFinishEarly').click();
  assert.equal(w.S.custom.rounds, 2);
  assert.equal(w.S.custom.fullRounds, 5);
  assert.equal(nodeFor('#runScoreLabel').textContent, '/2 songs');

  // 6. Music Duel free endless live flow + EN/ES i18n coverage
  const duelSongA = { slug: 'a', title: 'Song A', artist: 'Artist A', year: 2012, streams: 900000000, art: 'https://img/a', trackId: 2001 };
  const duelSongB = { slug: 'b', title: 'Song B', artist: 'Artist B', year: 2018, streams: 1200000000, art: 'https://img/b', trackId: 2002 };
  const duelSongC = { slug: 'c', title: 'Song C', artist: 'Artist C', year: 2020, streams: 600000000, art: 'https://img/c', trackId: 2003 };
  ds.kind = 'year'; ds.hubSlot = null; ds.challenge = null; ds.over = false; ds.busy = false;
  ds.a = duelSongB; ds.b = duelSongC; ds.score = 2; ds.best = 5; ds.newBest = false;
  ds.history = [
    { a: duelSongA, b: duelSongB, won: true },
    { a: duelSongB, b: duelSongC, won: true }
  ];
  nodeFor('#duel').hidden = false;
  nodeFor('#duelModal').hidden = true;
  nodeFor('#duelBack').click();
  assert.equal(nodeFor('#leaveRunModal').hidden, false);
  assert.equal(nodeFor('#leaveRunTitle').textContent, 'Leave this duel?');
  assert.equal(nodeFor('#leaveRunSummary').textContent, 'Score 2 · Best 5');
  assert.equal(nodeFor('#leaveFinishEarly').hidden, false);
  // Leave to menu does NOT end the duel run
  nodeFor('#leaveConfirmExit').click();
  assert.equal(ds.over, false);
  assert.equal(nodeFor('#lobby').hidden, false);
  // Re-open & click Finish & see result -> opens #duelModal cleanly with ended-early summary note
  nodeFor('#duel').hidden = false;
  nodeFor('#duelBack').click();
  nodeFor('#leaveFinishEarly').click();
  assert.equal(ds.over, true);
  assert.equal(nodeFor('#duelModal').hidden, false);
  assert.equal(String(nodeFor('#duelFinalScore').textContent), '2');
  assert.equal(nodeFor('#duelSummaryNote').textContent, 'Ended cleanly after 2 rounds.');

  const i18n = ctx.window.TuneUpI18n;
  for (const key of [
    'leaveClassicTitle', 'leaveArtistTitle', 'leaveDuelTitle',
    'leaveStagesPlayed', 'leaveStageProgress', 'leaveSongsPlayed', 'leaveSongProgress',
    'leaveDuelSummary', 'verdictEndedEarly', 'playedOf', 'duelEndedEarlyNoteOne', 'duelEndedEarlyNote'
  ]) {
    i18n.set('en');
    const enVal = i18n.t(key);
    i18n.set('es');
    const esVal = i18n.t(key);
    assert.ok(enVal && enVal !== key, `missing EN i18n key: ${key}`);
    assert.ok(esVal && esVal !== key, `missing ES i18n key: ${key}`);
  }
});

test('Wave 164: zero-delay synchronous ambient vibe apply & per-genre/era + guess-speed Classic adaptive engine', () => {
  const realCtx = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'), realCtx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'duel-streams-v1.js'), 'utf8'), realCtx);

  const { t, ctx, storage } = setupGame({ songs: realCtx.window.SONGS });
  ctx.window.DUEL_STREAMS_V1 = realCtx.window.DUEL_STREAMS_V1;
  const stMap = new Map(realCtx.window.DUEL_STREAMS_V1.items.map(([id, st]) => [String(id), st]));

  // 1. Synchronous ambient vibe apply on pre-warmed cache (0ms, no Promise wait) + zero spoiler during play
  const art600 = 'https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/aa/bb/cc/600x600bb.jpg';
  const sampleKey = t.ambientSampleUrl(art600);
  assert.match(sampleKey, /\/100x100bb\.jpg$/);
  t.clearAmbientArt();
  assert.equal(ctx.document.body.dataset.vibe, undefined);
  t.ambientCache.set(sampleKey, { rgb: '26,163,218', hex: '#1aa3da', deep: '12,48,72', ink: '#06130d' });
  t.warmAmbientArt(art600);
  assert.equal(ctx.document.body.dataset.vibe, undefined, 'warmAmbientArt must never spoil color before reveal');
  t.setAmbientArt(art600);
  assert.equal(ctx.document.body.dataset.vibe, 'on', 'setAmbientArt must activate synchronously on cache hit');
  assert.equal(ctx.document.body.style._props['--vibe-hex'], '#1aa3da');

  // 2. Guess-speed sensitivity in current run (0.1s snipes vs 15s last-try wins)
  t.S.genre = 'all';
  t.S.era = 'all';
  t.S.stages = [
    { done: true, won: true, guesses: [{ kind: 'ok' }], slug: 'a', title: 'A', artist: 'X' },
    { done: true, won: true, guesses: [{ kind: 'ok' }], slug: 'b', title: 'B', artist: 'Y' },
    { done: true, won: true, guesses: [{ kind: 'ok' }], slug: 'c', title: 'C', artist: 'Z' }
  ];
  const fastRunProf = t.getClassicAdaptiveProfile();
  t.S.stages = [
    { done: true, won: true, guesses: [1, 2, 3, 4, 5], slug: 'a', title: 'A', artist: 'X' },
    { done: true, won: true, guesses: [1, 2, 3, 4, 5], slug: 'b', title: 'B', artist: 'Y' },
    { done: true, won: true, guesses: [1, 2, 3, 4, 5], slug: 'c', title: 'C', artist: 'Z' }
  ];
  const slowRunProf = t.getClassicAdaptiveProfile();
  assert.ok(fastRunProf.skill > slowRunProf.skill + 0.15, `fast 0.1s wins (${fastRunProf.skill}) should rank higher than slow 15s wins (${slowRunProf.skill})`);

  // 3. Per-genre + per-era EMA learning persisted under tl:classic:skill
  const pop2010 = { genre: 'pop', year: 2015 };
  const rockOld = { genre: 'rock', year: 1986 };
  for (let i = 0; i < 5; i++) {
    t.recordClassicAdaptiveResult(pop2010, true, 1);  // 0.1s snipe
    t.recordClassicAdaptiveResult(rockOld, false, 5); // miss
  }
  const savedMap = t.loadClassicSkillMap();
  assert.ok(storage.has('tl:classic:skill'), 'skill map should persist under tl:classic:skill');
  assert.ok(savedMap.g.pop.s > 0.7 && savedMap.e.y10.s > 0.7, `expected strong pop/y10 skill, got ${JSON.stringify(savedMap)}`);
  assert.ok(savedMap.g.rock.s < -0.6 && savedMap.e.old.s < -0.6, `expected gentle rock/old skill, got ${JSON.stringify(savedMap)}`);
  assert.ok(t.getClassicSongAffinity(pop2010, savedMap) > 0.7);
  assert.ok(t.getClassicSongAffinity(rockOld, savedMap) < -0.6);

  // Filtered genre/era adapts profile directly
  t.S.stages = [];
  t.S.genre = 'pop'; t.S.era = 'y10';
  const popProf = t.getClassicAdaptiveProfile();
  t.S.genre = 'rock'; t.S.era = 'old';
  const rockProf = t.getClassicAdaptiveProfile();
  assert.ok(popProf.skill > rockProf.skill + 0.45, `pop/2010s skill (${popProf.skill}) should clearly exceed rock/pre-2000 (${rockProf.skill})`);

  // 4. Monte Carlo on Stage 2 (Medium) & Stage 3 (Hard): strong Pop 2010s draws deeper variety than weak Rock pre-2000
  t.S.stage = 2;
  t.S.genre = 'pop'; t.S.era = 'y10';
  t.S.pool = t.computePoolForStage(2).pool;
  let popSum = 0;
  for (let i = 0; i < 250; i++) {
    const p = t.pickSong(0);
    popSum += (stMap.get(String(p.trackId)) || 100000000);
  }
  const popAvg = popSum / 250;

  // Compare same Pop 2010s pool if player instead struggles on Pop 2010s!
  storage.delete('tl:classic:skill');
  for (let i = 0; i < 5; i++) t.recordClassicAdaptiveResult(pop2010, false, 5);
  let popWeakSum = 0;
  for (let i = 0; i < 250; i++) {
    const p = t.pickSong(0);
    popWeakSum += (stMap.get(String(p.trackId)) || 100000000);
  }
  const popWeakAvg = popWeakSum / 250;
  assert.ok(popWeakAvg > popAvg * 1.08, `struggling Pop 2010s avg streams (${Math.round(popWeakAvg)}) should favor bigger hits than pro Pop 2010s (${Math.round(popAvg)})`);
});
