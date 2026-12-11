const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');

test('Wave 172: Cloudflare build generates 100 global /quiz/<slug> SEO pages and enriched sitemap without Party or Score Card', () => {
  const distDir = path.join(ROOT, 'dist');
  assert.ok(!fs.existsSync(path.join(distDir, 'party.html')), 'dist/party.html must not exist');
  assert.ok(!fs.existsSync(path.join(distDir, 'party.js')), 'dist/party.js must not exist');
  assert.ok(!fs.existsSync(path.join(distDir, 'score-card.js')), 'dist/score-card.js must not exist');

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
  assert.doesNotMatch(sm, /https:\/\/tuneup\.my\.id\/party<\/loc>/);
  assert.match(sm, /https:\/\/tuneup\.my\.id\/quiz\/taylor-swift<\/loc>/);
  const locCount = (sm.match(/<loc>/g) || []).length;
  assert.ok(locCount >= 114, `Expected >= 114 URLs in dist/sitemap.xml, got ${locCount}`);
});
