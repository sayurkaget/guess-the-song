const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const TuneUpCard = require('../score-card.js');

test('Wave 171: TuneUpCard builds Daily /300 hub and Mini-Game spoiler-free score cards', () => {
  const hubModel = TuneUpCard.buildCardData({
    kind: 'hub',
    totalScore: 280,
    day: '2026-12-11',
    streak: 5,
    games: [
      { name: 'Finish the Lyric', summary: '3/3 words', score: 100, color: '#fb7185' },
      { name: 'MV Frame', summary: 'Solved in 2/5', score: 80, color: '#e3c74a' },
      { name: 'Hair Peek', summary: 'Solved in 1/5', score: 100, color: '#a78bfa' }
    ],
    url: 'https://tuneup.my.id/daily'
  });
  assert.equal(hubModel.kind, 'hub');
  assert.equal(hubModel.scoreMain, '280');
  assert.equal(hubModel.scoreSub, '/ 300');
  assert.equal(hubModel.games.length, 3);
  assert.match(hubModel.subtitle, /5-day streak/);
  assert.equal(hubModel.filename, 'tuneup-daily-2026-12-11.png');

  const miniModel = TuneUpCard.buildCardData({
    kind: 'mini',
    gameId: 'finish',
    gameName: 'Finish the Lyric',
    won: true,
    scoreMain: '3',
    scoreSub: '/ 3',
    verdict: 'PERFECT! 3/3 WORDS',
    pips: ['right', 'right', 'right'],
    url: 'https://tuneup.my.id/finish-the-lyric'
  });
  assert.equal(miniModel.kind, 'mini');
  assert.equal(miniModel.theme, 'rose');
  assert.equal(miniModel.kicker, 'FINISH THE LYRIC');
  assert.equal(miniModel.scoreMain, '3');
  assert.equal(miniModel.filename, 'tuneup-finish-score.png');
});

test('Wave 171: Cloudflare build generates /party, 100 global /quiz/<slug> pages, and enriched sitemap', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.ok(fs.existsSync(path.join(distDir, 'party.html')), 'dist/party.html must exist');
  assert.ok(fs.existsSync(path.join(distDir, 'score-card.js')), 'dist/score-card.js must exist');
  assert.ok(fs.existsSync(path.join(distDir, 'party.js')), 'dist/party.js must exist');

  const quizDir = path.join(distDir, 'quiz');
  assert.ok(fs.existsSync(quizDir), 'dist/quiz directory must exist');
  const quizFiles = fs.readdirSync(quizDir).filter((f) => f.endsWith('.html'));
  assert.equal(quizFiles.length, 100, 'Must generate 100 global artist quiz SEO pages');
  assert.ok(quizFiles.includes('taylor-swift.html'));
  assert.ok(quizFiles.includes('the-weeknd.html'));
  assert.ok(quizFiles.includes('bts.html'));

  const tsHtml = fs.readFileSync(path.join(quizDir, 'taylor-swift.html'), 'utf8');
  assert.match(tsHtml, /<title>Taylor Swift Guess the Song Quiz \(0\.1s Clips\) \| TuneUp<\/title>/);
  assert.match(tsHtml, /<link rel="canonical" href="https:\/\/tuneup\.my\.id\/quiz\/taylor-swift">/);
  assert.match(tsHtml, /window\.__TUNEUP_ARTIST_QUIZ__=\{"slug":"taylor-swift"/);

  const sm = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  assert.match(sm, /https:\/\/tuneup\.my\.id\/party<\/loc>/);
  assert.match(sm, /https:\/\/tuneup\.my\.id\/quiz\/taylor-swift<\/loc>/);
  const locCount = (sm.match(/<loc>/g) || []).length;
  assert.ok(locCount >= 115, `Expected >= 115 URLs in dist/sitemap.xml, got ${locCount}`);
});

test('Wave 171: /api/party/[code] validates room codes and routes to PARTY_ROOMS Durable Object', async () => {
  const mod = await import('file:///' + path.join(ROOT, 'functions/api/party/[code].js').replace(/\\/g, '/'));
  const badRes = await mod.onRequest({
    params: { code: 'bad!!' },
    request: new Request('https://tuneup.my.id/api/party/bad!!'),
    env: {}
  });
  assert.equal(badRes.status, 400);

  let routedName = '';
  let routedCodeParam = '';
  const okRes = await mod.onRequest({
    params: { code: 'tune' },
    request: new Request('https://tuneup.my.id/api/party/tune'),
    env: {
      PARTY_ROOMS: {
        getByName(name) {
          routedName = name;
          return {
            fetch(req) {
              routedCodeParam = new URL(req.url).searchParams.get('code');
              return Response.json({ ok: true, code: name });
            }
          };
        }
      }
    }
  });
  assert.equal(okRes.status, 200);
  assert.equal(routedName, 'TUNE');
  assert.equal(routedCodeParam, 'TUNE');
});
