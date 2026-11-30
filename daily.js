/* Daily resets globally at 00:00 UTC so every player worldwide gets the exact same Daily together. */
(function () {
  'use strict';
  const dayMs = 86400000;
  function previous(date) {
    return new Date(Date.parse(date + 'T00:00:00Z') - dayMs).toISOString().slice(0, 10);
  }
  function day(now = new Date()) {
    return now.toISOString().slice(0, 10);
  }
  function nextReset(now = new Date()) {
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 0, 0, 0, 0));
  }
  function hash(text) {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  const V2_START = '2026-11-23';
  function plan(pool, date) {
    const active = date < V2_START ? pool.filter((r) => r[8] !== 'v2') : pool;
    const source = active.length >= 5 ? active : pool;
    const chosen = [], artists = new Set();
    for (let tier = 1; tier <= 5; tier++) {
      const candidates = source.filter((r) => r[2] === tier).slice().sort((a, b) => {
        const ka = a[0] + '|' + a[1], kb = b[0] + '|' + b[1];
        return hash('daily-v1|' + date + '|' + ka) - hash('daily-v1|' + date + '|' + kb) || (ka < kb ? -1 : ka > kb ? 1 : 0);
      });
      const picked = candidates.find((r) => !artists.has(r[1]) && !chosen.some((c) => c[0] === r[0] && c[1] === r[1]));
      if (!picked) throw new Error('Daily pool needs five distinct artists');
      chosen.push(picked); artists.add(picked[1]);
    }
    // Keep the established date schedule, selecting one of its five tracks.
    return [chosen[hash('daily-single|' + date) % chosen.length]];
  }
  function streak(completed, today = day()) {
    const dates = [...new Set(completed)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today).sort();
    const all = new Set(dates);
    let current = 0, cursor = all.has(today) ? today : previous(today);
    while (all.has(cursor)) { current++; cursor = previous(cursor); }
    let best = 0, run = 0, last = '';
    for (const d of dates) { run = previous(d) === last ? run + 1 : 1; best = Math.max(best, run); last = d; }
    return { current, best };
  }
  function restore(value, slugs) {
    if (!value || !Array.isArray(value.stages) || slugs.length !== 1) return null;
    // Migrate the matching song from the old five-stage Daily, if already played.
    const r = value.stages.find((record) => record && record.slug === slugs[0]);
    if (!r) return null;
    if (!Array.isArray(r.guesses) || r.guesses.length > 5 ||
        r.guesses.some((g) => !g || !['right','wrong','near','skip'].includes(g.t))) return null;
    const won = r.guesses.some((g) => g.t === 'right');
    const done = won || r.guesses.length === 5;
    return { stages: [{ ...r, won, done }], stage: 0, runDone: done };
  }
  function remaining(now = new Date()) {
    const seconds = Math.max(0, Math.ceil((nextReset(now).getTime() - now.getTime()) / 1000));
    return Math.floor(seconds / 3600) + 'h ' + Math.floor(seconds % 3600 / 60) + 'm';
  }
  window.DailyGame = { day, previous, nextReset, plan, streak, restore, remaining };
})();
