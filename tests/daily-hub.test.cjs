const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const Hub = require('../daily-hub.js');
const ArtistDetective = require('../artist-game.js');

function loadBrowserGlobal(relPath, key) {
  const code = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
  const ctx = { window: {}, globalThis: {} };
  ctx.window = ctx;
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);
  return ctx[key];
}

test('TuneUpDailyHub.planDay is deterministic, picks 3 distinct games from 9, and varies across days', () => {
  assert.equal(Hub.GAMES.length, 9);
  const a1 = Hub.planDay('2026-11-24');
  const a2 = Hub.planDay('2026-11-24');
  assert.deepEqual(a1, a2);
  assert.equal(a1.length, 3);
  assert.equal(new Set(a1.map((s) => s.gameId)).size, 3);
  assert.deepEqual([...a1.map((s) => s.diffKey)].sort(), ['easy', 'hard', 'medium']);
  assert.deepEqual([...a1.map((s) => s.diffTier)].sort((x, y) => x - y), [1, 2, 3]);

  const seenGames = new Set();
  const seenCombos = new Set();
  for (let d = 1; d <= 30; d++) {
    const dayStr = `2026-12-${String(d).padStart(2, '0')}`;
    const plan = Hub.planDay(dayStr);
    assert.equal(plan.length, 3);
    assert.equal(new Set(plan.map((s) => s.gameId)).size, 3);
    plan.forEach((s) => seenGames.add(s.gameId));
    seenCombos.add(plan.map((s) => s.gameId).join(','));
  }
  assert.equal(seenGames.size, 9, 'All 9 music games should rotate into the Daily spin pool');
  assert.ok(seenCombos.size >= 15, 'Daily combinations should stay varied across a month');
});

test('TuneUpDailyHub scoring helpers calculate exact 0..100 points across tries and pairs', () => {
  assert.equal(Hub.scoreTries(true, 1, 5), 100);
  assert.equal(Hub.scoreTries(true, 2, 5), 80);
  assert.equal(Hub.scoreTries(true, 5, 5), 20);
  assert.equal(Hub.scoreTries(false, 5, 5), 0);
  assert.equal(Hub.scoreTries(true, 1, 10), 100);
  assert.equal(Hub.scoreTries(true, 10, 10), 10);

  assert.equal(Hub.scorePairs(0, 5), 0);
  assert.equal(Hub.scorePairs(3, 5), 60);
  assert.equal(Hub.scorePairs(5, 5), 100);
});

test('TuneUpDailyHub.streakOverview computes 28-day grid, current/best streak, and next milestone', () => {
  const ov = Hub.streakOverview(['2026-11-20', '2026-11-22', '2026-11-23', '2026-11-24'], '2026-11-24');
  assert.equal(ov.days28.length, 28);
  assert.equal(ov.days28[27].day, '2026-11-24');
  assert.equal(ov.days28[27].isToday, true);
  assert.equal(ov.days28[27].played, true);
  assert.equal(ov.current, 3);
  assert.equal(ov.best, 3);
  assert.equal(ov.totalDays, 4);
  assert.equal(ov.nextMilestone, 7);

  const emptyOv = Hub.streakOverview([], '2026-11-24');
  assert.equal(emptyOv.current, 0);
  assert.equal(emptyOv.best, 0);
  assert.equal(emptyOv.nextMilestone, 3);
});

test('TuneUpDailyHub.summarizeHistogram builds 15 bands, beatPct, rank, and handles empty fallback', () => {
  const bands = new Array(15).fill(0);
  bands[5] = 4;  // 100-119
  bands[10] = 6; // 200-219
  bands[12] = 2; // 240-259 (user band)
  bands[14] = 1; // 280-300
  const s = Hub.summarizeHistogram({ plays: 13, avgScore: 188, bands }, 245);
  assert.equal(s.bands.length, 15);
  assert.equal(s.bands[12].isUser, true);
  assert.equal(s.plays, 13);
  assert.equal(s.rank, 2); // 1 player strictly above band 12 -> rank #2
  assert.ok(s.beatPct >= 70 && s.beatPct <= 95);

  const solo = Hub.summarizeHistogram(null, 260);
  assert.equal(solo.plays, 1);
  assert.equal(solo.bands.length, 15);
  assert.equal(solo.bands[13].isUser, true);
});

test('TUNEUP_DAILY_HUB_DATA banks are verified against songs.js and ArtistDetective top 530 roster', () => {
  const Data = loadBrowserGlobal('daily-hub-data.js', 'TUNEUP_DAILY_HUB_DATA');
  const songs = loadBrowserGlobal('songs.js', 'SONGS');
  const duelStreams = loadBrowserGlobal('duel-streams-v1.js', 'DUEL_STREAMS_V1');

  assert.ok(Data && Array.isArray(Data.mvBank) && Data.mvBank.length >= 280);
  assert.ok(Array.isArray(Data.hairBank) && Data.hairBank.length >= 240);
  assert.ok(Array.isArray(Data.lyricBank) && Data.lyricBank.length >= 250);
  assert.ok(Array.isArray(Data.albumBank) && Data.albumBank.length >= 285);
  assert.ok(Array.isArray(Data.factBank) && Data.factBank.length >= 260);
  assert.equal(Data.hairBank.filter((r) => String(r[2]).includes('upload.wikimedia.org')).length, 0, 'hairBank must use thumb.wikimedia.org thumbnails');
  assert.equal(Data.hairBank.filter((r) => String(r[2]).includes('www.theaudiodb.com')).length, 0, 'hairBank must use r2.theaudiodb.com instead of dead www.theaudiodb.com');

  const trackIds = new Set(songs.map((s) => String(s[7] || '')));
  for (const row of Data.albumBank) {
    const [album, artist, artUrl, diff, trackId, anchorTitle, year] = row;
    assert.ok(album && artist && anchorTitle, 'albumBank row must have album, artist, and anchorTitle');
    assert.match(artUrl, /^https:\/\//);
    assert.ok(diff >= 1 && diff <= 3);
    assert.ok(year >= 1950 && year <= 2030);
    assert.ok(trackIds.has(String(trackId)), `albumBank trackId ${trackId} (${album}) must exist in songs.js`);
  }
  const seenYt = new Set();
  const mvFramesDir = path.join(ROOT, 'mv-frames');
  for (const row of Data.mvBank) {
    const [title, artist, ytId, tier, year, genre, artUrl, trackId] = row;
    assert.ok(title && artist && genre, 'mvBank row must have title, artist, and genre');
    assert.match(ytId, /^[A-Za-z0-9_-]{11}$/, `invalid ytId ${ytId}`);
    assert.ok(!seenYt.has(ytId), `duplicate ytId ${ytId}`);
    seenYt.add(ytId);
    assert.ok(tier >= 1 && tier <= 3);
    assert.ok(year >= 1950 && year <= 2030);
    assert.match(artUrl, /^https:\/\//);
    assert.ok(trackIds.has(String(trackId)), `mvBank trackId ${trackId} (${title}) must exist in songs.js`);
    for (let f = 1; f <= 3; f++) {
      const fp = path.join(mvFramesDir, `${ytId}_${f}.webp`);
      assert.ok(fs.existsSync(fp) && fs.statSync(fp).size > 2000, `missing local scene still ${ytId}_${f}.webp`);
    }
  }

  let lyricNonZero = 0;
  for (const row of Data.lyricBank) {
    const [trackId, title, artist, art, , , lines, ytId, lyricStart] = row;
    assert.ok(trackIds.has(String(trackId)), `lyricBank trackId ${trackId} (${title}) must exist in songs.js`);
    assert.ok(title && artist && /^https:\/\//.test(art));
    assert.equal(lines.length, 5);
    lines.forEach((ln) => assert.ok(typeof ln === 'string' && ln.trim().length >= 5));
    assert.match(String(ytId || ''), /^[A-Za-z0-9_-]{11}$/, `lyricBank ${title} must include valid 11-char ytId`);
    assert.ok(Number.isInteger(lyricStart) && lyricStart >= 0 && lyricStart <= 75, `lyricBank ${title} lyricStart must be 0..75s`);
    if (lyricStart > 0) lyricNonZero++;
  }
  assert.ok(lyricNonZero >= 240, `Expected >= 240 lyricBank tracks with synced non-zero timestamps, got ${lyricNonZero}`);
  const byTitle = new Map(Data.lyricBank.map((r) => [r[1], r]));
  assert.equal(byTitle.get('7 rings')[8], 12);
  assert.equal(byTitle.get('Kill Bill')[8], 12);
  assert.equal(byTitle.get('Firework')[8], 7);
  assert.equal(byTitle.get("Sweet Child O' Mine")[8], 44);
  assert.equal(byTitle.get('good 4 u')[8], 5);
  assert.equal(byTitle.get("Don't Start Now")[8], 1);
  assert.equal(byTitle.get('Lose Yourself')[7], 'Wj7lL6eDOqc');
  assert.equal(byTitle.get('Take On Me')[7], 'MIgK3zOk0zg');
  assert.equal(byTitle.get('Numb')[7], 'vuFdq_jWeko');
  assert.equal(byTitle.get('Wake Me Up')[7], '5y_KJAg8bHI');
  assert.equal(byTitle.get('Fix You')[7], 'Oncu0bgdcXU');
  assert.equal(byTitle.get('bad guy')[7], 'ZD6rXLXZOEI');
  assert.equal(byTitle.get('Smells Like Teen Spirit')[7], '7TDeBi34OtE');
  assert.equal(byTitle.get('Blank Space')[7], 'dC9QIUKviJU');

  const roster = ArtistDetective.buildRoster(songs, duelStreams);
  const artistIds = new Set(roster.map((a) => a.id));
  for (const row of Data.hairBank) {
    const [artistId, name, imgUrl, diff, crop] = row;
    assert.ok(artistIds.has(artistId), `hairBank artistId ${artistId} (${name}) must exist in ArtistDetective roster`);
    assert.match(imgUrl, /^https:\/\//);
    assert.ok(diff >= 1 && diff <= 3);
    assert.ok(Array.isArray(crop) && crop.length === 8, `hairBank ${name} must have 8-element YuNet framing/curtain crop`);
    const [lx, ty, wp, c0, c1, c2, c3, c4] = crop;
    assert.ok(lx <= 0 && ty <= 0 && wp >= 100 && lx + wp >= 100, `hairBank ${name} framing must cover card cleanly`);
    assert.ok(c0 > c1 && c1 > c2 && c2 > c3 && c3 > c4 && c4 > 0, `hairBank ${name} curtains must decrease strictly`);
  }

  let facts = 0, caps = 0;
  for (const row of Data.factBank) {
    const [isFact, diff, claimEn, claimId, expEn, expId] = row;
    assert.ok(isFact === 0 || isFact === 1);
    if (isFact === 1) facts++; else caps++;
    assert.ok(diff >= 1 && diff <= 3);
    assert.ok(claimEn.length > 10 && claimId.length > 10);
    assert.ok(expEn.length > 10 && expId.length > 10);
  }
  assert.ok(facts >= 70 && caps >= 70, `factBank must stay balanced (facts=${facts}, caps=${caps})`);
  assert.ok(Data.lyricBank.length >= 160, `lyricBank expected >= 160 songs, got ${Data.lyricBank.length}`);
  assert.ok(Data.factBank.length >= 160, `factBank expected >= 160 facts, got ${Data.factBank.length}`);
});

test('/api/daily-stats supports kind=hub with 15-band D1 aggregation and strict 0..300 validation', async () => {
  const { onRequest } = await import(
    'file://' + path.join(ROOT, 'functions/api/daily-stats.js').replace(/\\/g, '/')
  );

  // Minimal in-memory D1 mock for daily_hub_stats
  const hubTable = new Map();
  const mockDb = {
    prepare(sql) {
      let bound = [];
      return {
        bind(...args) { bound = args; return this; },
        async run() {
          if (/INSERT INTO daily_hub_stats/i.test(sql)) {
            const [day, score, ...bands] = bound;
            const cur = hubTable.get(day) || { day, plays: 0, score_sum: 0, bands: new Array(15).fill(0) };
            cur.plays += 1;
            cur.score_sum += Number(score);
            for (let i = 0; i < 15; i++) cur.bands[i] += Number(bands[i] || 0);
            hubTable.set(day, cur);
          }
          return { success: true };
        },
        async first() {
          if (/FROM daily_hub_stats/i.test(sql)) {
            const day = bound[0];
            const cur = hubTable.get(day);
            if (!cur) return null;
            const out = { plays: cur.plays, score_sum: cur.score_sum };
            for (let i = 0; i < 15; i++) out['b' + i] = cur.bands[i];
            return out;
          }
          return null;
        }
      };
    }
  };
  const env = { FEEDBACK_DB: mockDb };
  const makePost = (body) => onRequest({
    request: new Request('https://tuneup.my.id/api/daily-stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: 'https://tuneup.my.id' },
      body: JSON.stringify(body)
    }),
    env
  });

  const today = new Date().toISOString().slice(0, 10);
  // Invalid scores rejected
  const badLow = await makePost({ kind: 'hub', day: today, score: -5 });
  assert.equal(badLow.status, 400);
  const badHigh = await makePost({ kind: 'hub', day: today, score: 305 });
  assert.equal(badHigh.status, 400);

  // Valid POST #1: score 245 -> band 12
  const r1 = await makePost({ kind: 'hub', day: today, score: 245 });
  assert.equal(r1.status, 200);
  const j1 = await r1.json();
  assert.equal(j1.ok, true);
  assert.equal(j1.kind, 'hub');
  assert.equal(j1.plays, 1);
  assert.equal(j1.avgScore, 245);
  assert.equal(j1.bands.length, 15);
  assert.equal(j1.bands[12], 1);

  // Valid POST #2: score 300 -> band 14
  const r2 = await makePost({ kind: 'hub', day: today, score: 300 });
  assert.equal(r2.status, 200);
  const j2 = await r2.json();
  assert.equal(j2.plays, 2);
  assert.equal(j2.avgScore, 273);
  assert.equal(j2.bands[12], 1);
  assert.equal(j2.bands[14], 1);

  // Valid GET
  const g1 = await onRequest({
    request: new Request(`https://tuneup.my.id/api/daily-stats?kind=hub&day=${today}`),
    env
  });
  assert.equal(g1.status, 200);
  const gj = await g1.json();
  assert.equal(gj.plays, 2);
  assert.equal(gj.avgScore, 273);
  assert.deepEqual(gj.bands, j2.bands);
});

test('Wave 99 files are wired in index.html, sw.js, and tools/build-cloudflare.cjs', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
  const build = fs.readFileSync(path.join(ROOT, 'tools/build-cloudflare.cjs'), 'utf8');

  const appSrc = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  for (const script of ['daily-hub.js', 'mini-games.js']) {
    assert.match(html, new RegExp(`src="${script}"`));
    assert.match(sw, new RegExp(`'\\./${script}'`));
    assert.match(build, new RegExp(`'${script}'`));
  }
  assert.doesNotMatch(html, /src="daily-hub-data\.js"/);
  assert.match(appSrc, /daily-hub-data\.js/);
  assert.match(sw, /'\.\/daily-hub-data\.js'/);
  assert.match(build, /'daily-hub-data\.js'/);
  const mg = fs.readFileSync(path.join(ROOT, 'mini-games.js'), 'utf8');
  const app = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const sitemap = fs.readFileSync(path.join(ROOT, 'sitemap.xml'), 'utf8');
  assert.match(html, /id="dailyHub"[\s\S]*id="dhSpinPanel"[\s\S]*id="dhWheelStage"[\s\S]*id="dhWheelDisc"[\s\S]*id="dhWheelHub"[\s\S]*id="dhScorePanel"/);
  assert.match(html, /id="dailyNewPill"[\s\S]*id="runDailyNudge"[\s\S]*id="duelDailyNudge"/);
  assert.match(html, /id="dhShareBtn"[^>]*><svg class="btn-ico"[\s\S]*<span class="lbl">Share result<\/span>/);
  assert.match(html, /id="dhMenuBtn"[^>]*><svg class="btn-ico"[\s\S]*<span class="lbl">Back to menu<\/span>/);
  assert.match(html, /id="miniGame"[\s\S]*id="mgArena"[\s\S]*id="dhStepModal"/);
  assert.match(mg, /function playSpinTick\(/);
  assert.match(mg, /function playSpinLock\(/);
  const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');
  const lcss = fs.readFileSync(path.join(ROOT, 'layout.css'), 'utf8');
  assert.match(mg, /function renderAttemptPips\(/);
  assert.match(mg, /function searchAlbums\(/);
  assert.match(mg, /function spawnWinSparks\(/);
  assert.match(mg, /function playFxWin\(/);
  assert.doesNotMatch(html, /id="mgHistory"/);
  assert.match(mg, /mg-deck-card/);
  assert.match(mg, /mg-cover-disc/);
  assert.match(lcss, /@keyframes mgHeartBreak/);
  assert.match(lcss, /@keyframes mgSpark/);
  assert.match(lcss, /@keyframes spTilePop/);
  assert.match(lcss, /@keyframes spTileExact/);
  assert.match(app, /function triggerUiFx\(/);
  assert.match(app, /function spawnUiSparks\(/);
  assert.match(app, /mg-sparks-canvas/);
  assert.match(mg, /mg-sparks-canvas/);
  assert.match(lcss, /\.mg-sparks-canvas\{/);
  const correctPopBlock = lcss.match(/@keyframes mgCorrectPop\{[\s\S]*?\n\}/);
  assert.ok(correctPopBlock, 'mgCorrectPop keyframes must exist');
  assert.doesNotMatch(correctPopBlock[0], /border-color/, 'mgCorrectPop must stay pure GPU transform without border-color repaints');
  const wheelSuspBlock = lcss.match(/@keyframes dhWheelSuspense\{[\s\S]*?\n\}/);
  assert.ok(wheelSuspBlock, 'dhWheelSuspense keyframes must exist');
  assert.doesNotMatch(wheelSuspBlock[0], /filter:/, 'dhWheelSuspense must not animate filter on spinning wheel');
  const flPulseBlock = lcss.match(/@keyframes mgFlPulse\{[\s\S]*?\n\}/);
  assert.ok(flPulseBlock, 'mgFlPulse keyframes must exist');
  assert.doesNotMatch(flPulseBlock[0], /box-shadow/, 'mgFlPulse must stay GPU composited without box-shadow repaints');
  assert.match(css, /\.dh-wheel-rim\.is-spinning/, 'ambient aurora must pause during Daily Spin Wheel rotation');
  assert.match(html, /class="vibe-wash"/, 'index.html must include GPU vibe-wash layer inside .glow');
  assert.match(html, /id="setVibe"/, 'Settings modal must include Dynamic album color switch');
  assert.match(css, /body\[data-vibe="on"\] \.vibe-wash/, 'styles.css must activate vibe-wash when data-vibe="on"');
  assert.match(lcss, /body\[data-vibe="on"\] \.mg-fl-trackbar/, 'layout.css must tint Finish the Lyric under Dynamic Spotify Vibe');
  assert.match(lcss, /body\[data-vibe="on"\] \.mg-reveal-card\.is-win \.mg-rev-actions \.btn\.solid/, 'layout.css must tint mini-game reveal buttons under Dynamic Spotify Vibe');
  assert.match(lcss, /body\[data-vibe="on"\] #duelModal #duelAgain/, 'layout.css must tint Music Duel summary under Dynamic Spotify Vibe');
  assert.doesNotMatch(lcss, /body\[data-vibe="on"\] #resultModal/, 'Classic #resultModal must keep original colors without Dynamic Spotify Vibe');
  assert.doesNotMatch(lcss, /body\[data-vibe="on"\] #runModal/, 'Classic #runModal must keep original colors without Dynamic Spotify Vibe');
  assert.match(lcss, /@media\(hover:none\) and \(pointer:coarse\),\(max-width:720px\)\{[\s\S]*#volDock[\s\S]*display:none !important/, 'layout.css must hide volume controls on mobile viewports/touch devices');
  assert.match(app, /function isMobileNoVolume\(/, 'app.js must guard mobile devices against staying muted with hidden volume controls');
  assert.match(app, /function setAmbientArt\(/, 'app.js must define Dynamic Spotify Vibe extractor');
  assert.match(mg, /bridge\.setAmbientArt/, 'mini-games.js must wire Dynamic Spotify Vibe on Finish the Lyric and reveals');
  assert.match(app, /function popUiFloat\(/);
  assert.match(app, /renderAgBoard\(true\)/);
  assert.match(css, /\.glow\{[\s\S]*z-index:0;\s*isolation:isolate/);
  assert.match(css, /\.wrap\{[\s\S]*position:relative;\s*z-index:1/);
  assert.match(mg, /function initMvFrame\(/);
  assert.match(mg, /\/mv-frames\//);
  assert.doesNotMatch(mg, /mgMvFaceMask|mgMvBlurFx/);
  assert.match(mg, /const showAll = Boolean\(revealAll \|\| st\.done\)/);
  assert.doesNotMatch(mg, /HD ·/);
  assert.match(build, /'\/mv-frames\/\*'/);
  assert.doesNotMatch(mg, /mg-album-tint/);
  assert.doesNotMatch(mg, /mgPlayPreview/);
  assert.match(mg, /id="mgRevArt"/);
  assert.match(mg, /id="mgVolSlot"/);
  assert.match(app, /dockMiniVolume/);
  assert.match(app, /undockMiniVolume/);
  for (const slug of ['cover-pixel', 'mv-frame', 'hair-peek', 'fact-or-cap', 'lyric-guess']) {
    assert.match(app, new RegExp(`'${slug}'`));
    assert.match(mg, new RegExp(`'${slug}'`));
    assert.match(build, new RegExp(`slug:\\s*'${slug}'`));
    assert.match(sitemap, new RegExp(`/${slug}<`));
  }
  assert.doesNotMatch(html, /MV Spot|HairSpot/i);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'daily-hub.js'), 'utf8'), /MV Spot|HairSpot/i);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'badges.js'), 'utf8'), /MV Spot|HairSpot/i);
  assert.match(mg, /HAIR_CURTAIN_PCTS = \[77, 63, 49, 34, 18, 0\]/);
  assert.match(mg, /id="mgHairClip"[\s\S]*clip-path:inset\(0 0 \$\{curtains\[0\]\}% 0\)/);
  assert.match(mg, /const GAME_COLORS = \{/);
  assert.doesNotMatch(mg, /function diffLabel\(/);
  assert.match(mg, /awardMiniBadges\(\['cover1'\]\)/);
  assert.match(mg, /awardMiniBadges\(\['mv1'\]\)/);
  assert.match(mg, /awardMiniBadges\(\['hair1'\]\)/);
  assert.match(mg, /awardMiniBadges\(\['fact10'\]\)/);
  assert.match(mg, /awardMiniBadges\(\['lyric1'\]\)/);
  assert.match(lcss, /\.mg-hair-curtain\{[\s\S]*#06150e/);
  assert.match(lcss, /@keyframes mgCardWrong\{[^}]*rgba\(242,85,90/);
  assert.doesNotMatch(lcss, /@keyframes mgCardWrong\{[^}]*translateX/);
  assert.match(html, /class="head-actions"[\s\S]*id="openStats"[\s\S]*id="openSettings"[\s\S]*id="streakPillBtn"/);
  assert.doesNotMatch(html, /id="mgCatTabs"/);
  assert.match(lcss, /#lobby \.more-games-grid\{[^}]*repeat\(3,minmax\(0,1fr\)\)/);
  assert.match(html, /id="moreGamesCard"[\s\S]*class="arcade-row"[\s\S]*id="openDuel"[\s\S]*id="openArtistGame"[\s\S]*class="more-games-grid"/);
  assert.match(lcss, /\.ag-guess-card\.is-new\.is-fx-clue-exact\{animation:spCardEnter/);
  assert.doesNotMatch(app, /triggerUiFx\(newestCard/);
  const i18n = fs.readFileSync(path.join(ROOT, 'i18n.js'), 'utf8');
  assert.doesNotMatch(mg, /Top Hit:|Lagu Hit:/i);
  assert.doesNotMatch(app, /Top Hit:|Lagu Hit/i);
  assert.doesNotMatch(i18n, /Top Hit:|Lagu Hits?:/i);
  assert.match(app, /SKIP_SPOKEN_PREVIEW_IDS/);
  assert.match(app, /function setSafeArt\(/);
  assert.match(app, /function ensureSongsLoaded\(/);
  assert.match(html, /data-tab="mini"/);
  assert.doesNotMatch(html, /rel="preload" href="songs\.js/);
  assert.match(html, /href="site-guide\.css" media="print" onload="this\.media='all'"/);
  assert.match(html, /rel="preconnect" href="https:\/\/is1-ssl\.mzstatic\.com"/);
  assert.match(app, /pointerenter/);
  assert.doesNotMatch(app, /setTimeout\(\(\) => ensureSongsLoaded\(\), 0\)/);
  assert.match(app, /loading="lazy" decoding="async"/);
  assert.ok(fs.existsSync(path.join(ROOT, '_headers')), '_headers file must exist');
  const hdr = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8');
  assert.match(hdr, /\/songs\.js/);
  assert.match(hdr, /\/\*\.js[\s\S]*stale-while-revalidate/);
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'songs.js'), 'utf8'), /200x200bb\.jpg/);
  assert.match(lcss, /\.dh-breakdown\{[\s\S]*grid-template-columns:minmax\(0,1fr\)/);
  assert.match(lcss, /\.dh-row\{[\s\S]*min-width:0/);
  assert.match(app, /function dailyHubStats\(/);
  assert.match(app, /\$\('#duelTabs'\)\.hidden = Boolean\(ds\.hubSlot\)/);
  assert.match(app, /if \(!ds\.challenge \|\| ds\.hubSlot\)/);
  assert.match(app, /const duelFreeRuns = \{ streams: null, year: null \}/);
  assert.match(app, /const duelHubRuns = Object\.create\(null\)/);
  assert.match(app, /const artistHubRuns = Object\.create\(null\)/);
  assert.match(app, /const songHubRuns = Object\.create\(null\)/);
  assert.match(app, /function saveDuelFreeRun\(/);
  assert.match(app, /function syncArtistFreeRun\(/);
  assert.match(app, /function syncBackButton\(/);
  assert.match(app, /if \(!S\.daily \|\| S\.daily\.isArchive\) return;/);
  assert.match(app, /if \(ag\.hubSlot && ag\.hubSlot\.isArchive\) return;/);
  assert.match(app, /launchDailyArtistForHub = \(slot, onDone\) => ensureSongsLoaded\(\)\.then\(/);
  assert.match(mg, /const freeMiniSessions = Object\.create\(null\)/);
  assert.match(mg, /const dailyMiniSessions = Object\.create\(null\)/);
  assert.match(mg, /function clearFreeSessions\(/);
  assert.match(mg, /const isEs = \(\) => /);
  assert.doesNotMatch(mg, /const isId = /);
  assert.doesNotMatch(app, /tl:hub:v1:/);
  assert.match(app, /navigator\.vibrate/);
  assert.match(mg, /function encodeMiniChallenge\(/);
  assert.match(mg, /function parseMiniChallenge\(/);
  assert.match(mg, /function renderMiniStreakPill\(/);
  assert.doesNotMatch(mg, /id="mgYtToggle"|id="mgYtTag"|id="mgYtRestart"|id="mgYtLink"/);
  assert.match(mg, /id="mgYtWrap"/);
  assert.match(mg, /id="mgYtHost"/);
  assert.match(app, /playLyricAudio:/);
  assert.match(app, /youtube\.com\/iframe_api/);
  assert.match(mg, /navigator\.vibrate/);
  assert.match(mg, /ArrowLeft/);
  assert.match(html, /id="mgStreakPill"/);
  assert.match(html, /id="mgChallengeBar"/);
  assert.doesNotMatch(html, /id="dhSlotMachine"|id="dhLever"/);
  assert.match(html, /id="mgSwitcher"/);
  assert.match(html, /id="dhTodayBtn"/);
  assert.match(html, /id="dhArchiveBtn"/);
  assert.doesNotMatch(build, /Heardle Alternative|Spotle Alternative|Spotle-style/i);
  assert.doesNotMatch(app, /Heardle Alternative|Spotle Alternative/i);
  assert.match(mg, /WHEEL_EXTRA_LOOPS = \[3, 2, 3\]/);
  assert.match(mg, /WHEEL_SPIN_DURS = \[2150, 1850, 2550\]/);
  assert.match(mg, /function startWheelHum\(/);
  assert.match(mg, /function playWheelStart\(/);
  assert.match(mg, /function isTodayDone\(/);
  assert.match(mg, /function openDailyArchive\(/);
  assert.match(mg, /function renderMiniSwitcher\(/);
  assert.match(build, /3 Juegos Musicales de Hoy/);
  assert.match(sw, /gts-v\d{3}-wave/);
  assert.match(build, /gts-cf-v\d{3}-wave/);
});

test('Wave 119 mini-game challenge links round-trip spoiler-free and badge backfill reads tl:mg:stats', () => {
  const Badges = require('../badges.js');
  const mem = new Map();
  const storage = {
    get length() { return mem.size; },
    key: (i) => [...mem.keys()][i] ?? null,
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  const added = Badges.syncFromStats(storage, {
    dailyHub: { played: 3, bestScore: 265, bestStreak: 3 },
    mini: { games: { fact: { played: 12, won: 10, best: 11 } }, cover1: 1, mv1: 1, hair1: 1, lyric1: 1 }
  });
  const ids = added.map((b) => b.id);
  for (const need of ['dailyhub1', 'daily250', 'daily3', 'fact10', 'cover1', 'mv1', 'hair1', 'lyric1']) {
    assert.ok(ids.includes(need), 'expected badge backfill to unlock ' + need);
  }
  assert.ok(!ids.includes('daily300'));

  // Run mini-games.js inside minimal DOM sandbox to test encode/parse/compare round-trip
  const ctx = {
    window: {},
    document: { querySelector: () => null, querySelectorAll: () => [], addEventListener: () => {}, body: { dataset: {} } },
    localStorage: storage,
    navigator: {},
    location: { origin: 'https://tuneup.my.id', protocol: 'https:', hash: '', pathname: '/' },
    Buffer
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'daily-hub-data.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'daily-hub.js'), 'utf8'), ctx);
  vm.runInContext(fs.readFileSync(path.join(ROOT, 'mini-games.js'), 'utf8'), ctx);
  const UI = ctx.window.TuneUpDailyUI;
  const tok = UI.encodeMiniChallenge({ gameId: 'mv', index: 7, key: 'dQw4w9WgXcQ', won: true, tries: 2 });
  assert.ok(tok && tok.length > 10);
  assert.ok(!tok.includes('dQw4w9WgXcQ'), 'challenge token must not leak raw answer key');
  const parsed = UI.parseMiniChallenge('#mg=' + tok);
  assert.equal(parsed.gameId, 'mv');
  assert.equal(parsed.index, 7);
  assert.equal(parsed.won, true);
  assert.equal(parsed.tries, 2);
  assert.equal(UI.parseMiniChallenge('#mg=invalid!!!'), null);
  assert.equal(UI.compareMiniChallenge(parsed, true, 1).cls, 'is-win');
  assert.equal(UI.compareMiniChallenge(parsed, true, 2).cls, 'is-tie');
  assert.equal(UI.compareMiniChallenge(parsed, true, 4).cls, 'is-lose');
  assert.equal(UI.compareMiniChallenge(parsed, false, 5).cls, 'is-lose');

  // Wave 151: Finish the Lyric bank integrity, word matcher, challenge compare, and badge
  const Data = ctx.window.TUNEUP_DAILY_HUB_DATA;
  const songs = loadBrowserGlobal('songs.js', 'SONGS');
  const trackIds = new Set(songs.map((s) => String(s[7] || '')));
  assert.ok(Array.isArray(Data.finishBank) && Data.finishBank.length >= 150, `finishBank expected >= 150 songs, got ${Data.finishBank && Data.finishBank.length}`);
  const seenFinishIds = new Set();
  for (const row of Data.finishBank) {
    const [tid, title, artist, art, year, diff, startSec, lines] = row;
    assert.ok(trackIds.has(String(tid)), `finishBank trackId ${tid} (${title}) must exist in songs.js`);
    assert.ok(!seenFinishIds.has(String(tid)), `duplicate finishBank trackId ${tid}`);
    seenFinishIds.add(String(tid));
    assert.ok(title && artist && /^https:\/\//.test(art));
    assert.ok(year >= 1950 && year <= 2030 && diff >= 1 && diff <= 3);
    assert.ok(Number.isFinite(startSec) && startSec >= 0 && startSec <= 20);
    assert.ok(Array.isArray(lines) && lines.length >= 3);
    for (let li = 1; li < lines.length; li++) {
      assert.ok(lines[li][0] >= lines[li - 1][0] - 0.05, `non-monotonic line timestamps in ${title}`);
    }
    const blanks = lines.map((ln, li) => ({ ln, li })).filter((x) => Array.isArray(x.ln) && x.ln.length === 5);
    assert.equal(blanks.length, 3, `finishBank ${title} must have exactly 3 blanks`);
    const blankWords = new Set();
    for (let i = 0; i < blanks.length; i++) {
      const { ln, li } = blanks[i];
      const [lnStart, text, tokIdx, stopSec, word] = ln;
      const toks = String(text).split(/\s+/);
      assert.ok(tokIdx >= 1 && tokIdx < toks.length, `invalid blank token index in ${title}`);
      assert.ok(stopSec >= 3.0 && stopSec <= 27.5, `stopSec out of range in ${title}: ${stopSec}`);
      assert.ok(stopSec >= lnStart - 0.15, `stopSec before line start in ${title}: ${stopSec} < ${lnStart}`);
      if (li + 1 < lines.length) {
        assert.ok(stopSec <= lines[li + 1][0] + 0.35, `stopSec after next line start in ${title}: ${stopSec} > ${lines[li + 1][0]}`);
      }
      if (i > 0) assert.ok(stopSec - blanks[i - 1].ln[3] >= 3.0, `blanks too close in ${title}`);
      assert.match(word, /^[a-z]{3,11}$/, `invalid blank word "${word}" in ${title}`);
      assert.ok(!blankWords.has(word), `duplicate blank word "${word}" in ${title}`);
      blankWords.add(word);
    }
  }

  // Word matcher: exact, punctuation/case-insensitive, variant, typo on >=6 letters, strict on short words
  assert.equal(UI.matchFinishWord('Amazing', 'amazing'), true);
  assert.equal(UI.matchFinishWord('amzing', 'amazing'), true);
  assert.equal(UI.matchFinishWord('lovin', 'loving'), true);
  assert.equal(UI.matchFinishWord('tonite!', 'tonight'), true);
  assert.equal(UI.matchFinishWord('dead', 'dead'), true);
  assert.equal(UI.matchFinishWord('head', 'dead'), false);
  assert.equal(UI.matchFinishWord('can', 'man'), false);

  // Finish the Lyric friend challenge round-trip (higher words/3 wins)
  const finTok = UI.encodeMiniChallenge({ gameId: 'finish', index: 0, key: String(Data.finishBank[0][0]), won: true, tries: 3 }); // 2/3 words
  const finParsed = UI.parseMiniChallenge('#mg=' + finTok);
  assert.equal(finParsed.gameId, 'finish');
  assert.equal(UI.compareMiniChallenge(finParsed, true, 4).cls, 'is-win'); // 3/3 beats 2/3
  assert.equal(UI.compareMiniChallenge(finParsed, true, 3).cls, 'is-tie'); // 2/3 ties 2/3
  assert.equal(UI.compareMiniChallenge(finParsed, false, 2).cls, 'is-lose'); // 1/3 loses to 2/3

  // Finish3 badge backfill check
  const stFin = {
    getItem: (k) => (mem.has('f:' + k) ? mem.get('f:' + k) : null),
    setItem: (k, v) => mem.set('f:' + k, String(v))
  };
  const finAdded = Badges.syncFromStats(stFin, { mini: { finish3: 1 } });
  assert.ok(finAdded.some((b) => b.id === 'finish3'));

  // Wave 157: Finish the Lyric click-to-seek, Spotify Sync pill, and persistent volume dock wiring
  const appJs = fs.readFileSync(path.join(ROOT, 'app.js'), 'utf8');
  const mgJs = fs.readFileSync(path.join(ROOT, 'mini-games.js'), 'utf8');
  const layoutCss = fs.readFileSync(path.join(ROOT, 'layout.css'), 'utf8');
  assert.match(appJs, /const volDockEl\s*=\s*\$\('#volDock'\)/, 'app.js must cache #volDock reference so re-renders can never lose it');
  assert.match(appJs, /forceSeek\s*=\s*false/, 'playTrackSegment must support forceSeek for instant click-to-seek');
  assert.match(mgJs, /function seekFinishToLine\(/, 'mini-games.js must implement click-to-seek lyrics');
  assert.match(mgJs, /function setFinishLyricsSynced\(/, 'mini-games.js must implement Spotify-style lyric sync state');
  assert.match(mgJs, /id="mgFlSyncBtn"/, 'mini-games.js must render floating Sync pill button');
  assert.match(mgJs, /bodyEl\.querySelector\('#volDock'\)/, 'renderFinishStage must rescue #volDock before replacing #mgBody');
  assert.match(layoutCss, /\.mg-fl-sync-btn\.is-visible/, 'layout.css must style visible Spotify Sync pill');

  // Wave 158: Backup Clear/Paste UX, footer Finish the Lyric link, and desktop switcher wrap
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /id="backupClear"/, 'Settings backup must include one-tap Clear button');
  assert.match(html, /id="backupPaste"/, 'Settings backup must include one-tap Paste button');
  assert.match(html, /data-mode-link="finish"/, 'Footer nav must link to /finish-the-lyric');
  assert.match(appJs, /#backupClear/, 'app.js must wire #backupClear handler');
  // Wave 168: Lyric Guess authentic opening lyrics, zero censorship & accurate timestamps
  for (const row of Data.lyricBank) {
    assert.equal(row[6].length, 5, `lyricBank must have 5 lines for "${row[1]}"`);
    for (const ln of row[6]) {
      assert.doesNotMatch(ln, /\*{2,}|\b[a-z]-$/i, `lyricBank must never censor lyrics in "${row[1]}": "${ln}"`);
    }
  }
  const byLTitle = (t) => Data.lyricBank.find((r) => r[1] === t);
  assert.match(byLTitle('Hey Jude')[6][0], /^Hey Jude, don't make it bad/i);
  assert.equal(byLTitle('Hey Jude')[8], 0);
  assert.match(byLTitle('Sign of the Times')[6][0], /^Just stop your crying, it's a sign of the times/i);
  assert.match(byLTitle('Sweater Weather')[6][0], /^And all I am is a man/i);
  assert.match(byLTitle('Shallow')[6][0], /^Tell me something, girl/i);
  assert.match(byLTitle('Heather')[6][0], /^I still remember, third of December/i);
  assert.match(byLTitle('Unstoppable')[6][0], /^All smiles, I know what it takes to fool this town/i);
  assert.match(byLTitle('I Took a Pill in Ibiza')[6][0], /^I took a pill in Ibiza/i);
  assert.ok(byLTitle("Don't Start Now")[8] <= 3, "Don't Start Now must start at intro (~1s), not chorus (32s)");
  assert.match(appJs, /guideModes\.addEventListener\('click'/, 'app.js must intercept footer mode links for SPA navigation');
  assert.match(appJs, /tr\('confirmRestore'\)/, 'Backup confirm restore button must be localized');
});
