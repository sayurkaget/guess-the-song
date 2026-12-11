/* TuneUp — satu sesi = 5 tahap, Easy naik terus sampai Impossible.
   Gagal di satu tahap tidak menghentikan sesi; skor akhirnya X/5.
   Audio: potongan pratinjau 30 detik dari iTunes Search API (publik, tanpa API key).
   Catatan: teks yang dilihat pemain berbahasa Inggris; komentar sengaja
   dibiarkan berbahasa Indonesia supaya gampang kamu baca sendiri. */
(function () {
  'use strict';

  /* ================= konfigurasi ================= */

  // Panjang potongan (detik) yang terbuka di tebakan ke-1..ke-5. Sama untuk
  // semua tahap: yang naik antar-tahap hanyalah keniche-an lagunya, bukan
  // waktunya.
  const LADDER = [0.1, 0.5, 2, 8, 15];
  const TRIES  = LADDER.length;

  const DIFFS = {
    easy:       { label: 'Easy',       tiers: [1, 2] },
    medium:     { label: 'Medium',     tiers: [1, 2, 3] },
    hard:       { label: 'Hard',       tiers: [2, 3, 4] },
    expert:     { label: 'Expert',     tiers: [3, 4, 5] },
    impossible: { label: 'Impossible', tiers: [4, 5] }
  };
  // urutan tahap dalam satu sesi
  const ORDER  = ['easy', 'medium', 'hard', 'expert', 'impossible'];
  const STAGES = ORDER.length;

  const GENRES  = {
    all: 'All genres', pop: 'Pop', rock: 'Rock', hiphop: 'Hip-hop',
    rnb: 'R&B / Soul', edm: 'Electronic', indie: 'Indie', lain: 'Other'
  };
  const ERAS = {
    all: { label: 'All eras',    hit: function ()  { return true; } },
    old: { label: 'Before 2000', hit: function (y) { return y > 0 && y < 2000; } },
    y00: { label: '2000s',      hit: function (y) { return y >= 2000 && y < 2010; } },
    y10: { label: '2010s',      hit: function (y) { return y >= 2010 && y < 2020; } },
    y20: { label: '2020s',      hit: function (y) { return y >= 2020; } }
  };
  const GENRE_KEYS = Object.keys(GENRES).filter((k) => k !== 'all');
  const ERA_KEYS   = Object.keys(ERAS).filter((k) => k !== 'all');

  function normalizeMulti(raw, validKeys) {
    if (!raw || raw === 'all') return 'all';
    const parts = Array.isArray(raw) ? raw : String(raw).split(',');
    const picked = new Set();
    for (let i = 0; i < parts.length; i++) {
      const k = String(parts[i] || '').trim().toLowerCase();
      if (k === 'all') return 'all';
      if (validKeys.includes(k)) picked.add(k);
    }
    if (!picked.size || picked.size >= validKeys.length) return 'all';
    return validKeys.filter((k) => picked.has(k)).join(',');
  }
  function parseMulti(val, validKeys) {
    const normVal = normalizeMulti(val, validKeys);
    return normVal === 'all' ? [] : normVal.split(',');
  }
  function toggleMulti(cur, key, validKeys) {
    if (!key || key === 'all') return 'all';
    const set = new Set(parseMulti(cur, validKeys));
    if (set.has(key)) set.delete(key);
    else if (validKeys.includes(key)) set.add(key);
    return normalizeMulti([...set], validKeys);
  }
  function formatMulti(val, validKeys, labelOf, maxNames = 2) {
    const list = parseMulti(val, validKeys);
    if (!list.length) return labelOf('all');
    const labels = list.map(labelOf);
    if (labels.length <= maxNames) return labels.join(', ');
    return labels.slice(0, maxNames).join(', ') + ' +' + (labels.length - maxNames);
  }

  /* ================= util ================= */

  const $  = (s) => document.querySelector(s);
  const el = (t, c) => { const n = document.createElement(t); if (c) n.className = c; return n; };

  // buang tanda baca/diakritik supaya "Cariño" == "Carino", "Don't" == "Dont", dst.
  // Jalur cepat ASCII menghindarkan .normalize('NFD') mahal pada 95%+ judul berbahasa Inggris.
  const norm = (s) => {
    if (!s) return '';
    let out = String(s).toLowerCase();
    const nonAscii = /[^\x00-\x7f]/.test(out);
    if (nonAscii) out = out.normalize('NFD').replace(/\p{M}/gu, '');
    if (out.indexOf('(') >= 0 || out.indexOf('[') >= 0) out = out.replace(/\(.*?\)|\[.*?\]/g, ' ');
    // apostrof DIHAPUS, bukan jadi spasi -- "Don't" harus jadi "dont",
    // karena itu yang diketik pemain. Kalau jadi "don t" pencarian meleset.
    if (/['’ʼ`´]/.test(out)) out = out.replace(/['’ʼ`´]/g, '');
    if (out.indexOf('$') >= 0) out = out.replace(/\$/g, 's'); // judul bergaya: "Dat $tick" -> "dat stick"
    out = out.replace(/\b(feat|ft|with|and|the|dari|from)\b/g, ' ');
    out = nonAscii ? out.replace(/[^\p{L}\p{N} ]/gu, ' ') : out.replace(/[^a-z0-9 ]/g, ' ');
    return out.replace(/\s+/g, ' ').trim();
  };

  const slug = (s) => norm(s[0] + ' ' + s[1]).replace(/ /g, '-');

  // Identitas jawaban terpisah dari slug pencarian. Kredit kolaborasi dan
  // remaster dapat berbeda antaralbum, tetapi live/remix tetap versi berbeda.
  function recordingTitle(title) {
    return (title || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+[^)\]]*[)\]]/gi, ' ')
      .replace(/\s+(?:feat\.?|ft\.?|featuring)\s+.*$/i, ' ')
      .replace(/[([]\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\s*[)\]]/gi, ' ')
      .replace(/\s*-\s*(?:\d{4}\s+)?remaster(?:ed)?(?:\s+\d{4})?\s*$/i, ' ')
      .replace(/['’ʼ`´]/g, '').replace(/\$/g, 's')
      .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  }

  const COMPOUND_ARTISTS = [
    ['tyler the creator', /\btyler\s*,\s*the\s+creator\b/gi],
    ['earth wind fire', /\bearth\s*,\s*wind\s*(?:&|and)\s*fire\b/gi],
    ['simon garfunkel', /\bsimon\s*(?:&|and)\s*garfunkel\b/gi],
    ['of monsters and men', /\bof\s+monsters\s*(?:&|and)\s*men\b/gi],
    ['mumford sons', /\bmumford\s*(?:&|and)\s*sons\b/gi],
    ['iron wine', /\biron\s*(?:&|and)\s*wine\b/gi],
    ['peter bjorn and john', /\bpeter\s+bjorn\s*(?:&|and)\s*john\b/gi],
    ['edward sharpe the magnetic zeros', /\bedward\s+sharpe\s*(?:&|and)\s*the\s+magnetic\s+zeros\b/gi],
    ['the mamas the papas', /\bthe\s+mamas\s*(?:&|and)\s*the\s+papas\b/gi]
  ];
  const ARTIST_ALIASES = { 'silk sonic': ['bruno mars', 'anderson paak'] };

  function songArtists(song) {
    const artistKey = (name) => name.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
      .replace(/['’ʼ`´]/g, '').replace(/\$/g, 's').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
    const credits = [song.artist || ''];
    for (const m of (song.title || '').matchAll(/[([]\s*(?:feat\.?|ft\.?|featuring|with)\s+([^)\]]+)[)\]]/gi)) credits.push(m[1]);
    for (const m of (song.title || '').matchAll(/(?:^|\s)(?:feat\.?|ft\.?|featuring)\s+([^()[\]]+)/gi)) credits.push(m[1]);
    const keys = new Set();
    for (let credit of credits) {
      // Keep the full name too (e.g. Earth, Wind & Fire).
      keys.add(artistKey(credit));
      for (const [alias, pattern] of COMPOUND_ARTISTS) {
        const next = credit.replace(pattern, ',');
        if (next !== credit) {
          keys.add(alias);
          credit = next;
        }
      }
      for (const name of credit.split(/\s*(?:,|&|\b(?:featuring|feat|ft)\b\.?|\bwith\b|\band\b)\s*/i)) {
        const key = artistKey(name);
        if (key) keys.add(key);
      }
    }
    for (const [group, members] of Object.entries(ARTIST_ALIASES)) {
      if (keys.has(group)) members.forEach((m) => keys.add(m));
    }
    keys.delete('');
    return keys;
  }

  function sameArtist(a, b) {
    if (!a || !b) return false;
    const artists = songArtists(a);
    return [...songArtists(b)].some((artist) => artists.has(artist));
  }

  function sameRecording(a, b) {
    if (!a || !b) return false;
    if (a.trackId && b.trackId && String(a.trackId) === String(b.trackId)) return true;
    const title = recordingTitle(a.title);
    if (!title || title !== recordingTitle(b.title)) return false;
    return sameArtist(a, b);
  }

  function correctAnswer(pick) {
    return [pick, pick.pre].filter(Boolean).some((candidate) =>
      [S.song, S.meta].some((target) => sameRecording(candidate, target)));
  }

  function sameGuessArtist(pick) {
    return [pick, pick.pre].filter(Boolean).some((candidate) =>
      [S.song, S.meta].some((target) => sameArtist(candidate, target)));
  }

  function sameStageGuess(g, song) {
    return Boolean(g && g.t !== 'skip' && song && (
      (g.slug && song.slug && g.slug === song.slug) ||
      (norm(g.title) === norm(song.title) && norm(g.artist) === norm(song.artist))
    ));
  }

  function hash(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a += 0x6D2B79F5;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  const fmt = (n) => (n % 1 === 0 ? n.toFixed(0) : n.toFixed(1)) + 's';

  const LS = {
    get(k, dflt) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : dflt; } catch (e) { return dflt; } },
    set(k, v)    { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
    del(k)       { try { localStorage.removeItem(k); } catch (e) {} }
  };

  // Pengaturan pemain (tersimpan di browser). Semua default-nya aktif.
  const SET_KEYS = { autoplay: 'tl:set:autoplay', sfx: 'tl:set:sfx', hover: 'tl:duel:hoverPlay', anim: 'tl:set:anim', vibe: 'tl:set:vibe', lang: 'tl:set:lang' };
  const I18N = window.TuneUpI18n || null;
  const tr = (key, vars) => (I18N ? I18N.t(key, vars) : key);
  const genreLabel = (k) => (I18N && k === 'all' ? tr('allGenres') : I18N && k === 'lain' ? tr('otherGenre') : (GENRES[k] || k));
  const eraLabel = (k) => (I18N && k === 'all' ? tr('allEras') : I18N && k === 'old' ? tr('before2000') : ((ERAS[k] && ERAS[k].label) || k));
  const settings = {
    autoplay: LS.get(SET_KEYS.autoplay, true) !== false,
    sfx: LS.get(SET_KEYS.sfx, true) !== false,
    hover: LS.get(SET_KEYS.hover, true) !== false,
    anim: LS.get(SET_KEYS.anim, true) !== false,
    vibe: LS.get(SET_KEYS.vibe, true) !== false,
    lang: I18N ? I18N.load(localStorage) : 'en'
  };
  function applyAnimSetting() {
    if (typeof document === 'undefined' || !document.body) return;
    if (settings.anim) {
      if (typeof document.body.removeAttribute === 'function') document.body.removeAttribute('data-anim');
      else if (document.body.dataset) delete document.body.dataset.anim;
    } else if (document.body.dataset) {
      document.body.dataset.anim = 'off';
    }
  }
  applyAnimSetting();

  /* Dynamic Spotify Vibe — extracts dominant album color on a single 16x16 canvas */
  const ambientCache = new Map();
  const ambientPending = new Map();
  let ambientReqId = 0;
  let activeAmbientUrl = '';
  let ambientCanvas = null;
  function ambientSampleUrl(rawUrl) {
    const url = String(rawUrl || '').trim();
    if (!url) return '';
    const out = url
      .replace(/\/\d+x\d+bb\.(jpg|png|webp)(\?.*)?$/i, (m, ext, qs) => {
        return (m.startsWith('/100x100bb.') ? '/96x96bb.' : '/100x100bb.') + ext + (qs || '');
      })
      .replace(/\/ab67616100005174([a-f0-9]{24})/i, '/ab6761610000f178$1')
      .replace(/\/250x250-000000-80-0-0\.jpg$/i, '/56x56-000000-80-0-0.jpg');
    if (out === url && /^https:\/\/i\.scdn\.co\/image\//i.test(out)) {
      return out + (out.includes('?') ? '&' : '?') + 'vibe=1';
    }
    return out;
  }
  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    let h = 0, s = 0, l = (max + min) / 2;
    if (max !== min) {
      const d = max - min;
      s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
      if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h /= 6;
    }
    return [h, s, l];
  }
  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [Math.round(hue(h + 1 / 3) * 255), Math.round(hue(h) * 255), Math.round(hue(h - 1 / 3) * 255)];
  }
  function applyAmbientPalette(pal) {
    if (typeof document === 'undefined' || !document.body || !document.body.style) return;
    const st = document.body.style;
    if (!pal || !settings.vibe) {
      if (typeof document.body.removeAttribute === 'function') document.body.removeAttribute('data-vibe');
      else if (document.body.dataset) delete document.body.dataset.vibe;
      if (typeof st.removeProperty === 'function') {
        st.removeProperty('--vibe-rgb');
        st.removeProperty('--vibe-hex');
        st.removeProperty('--vibe-deep-rgb');
        st.removeProperty('--vibe-ink');
        st.removeProperty('--vibe-text');
      }
      return;
    }
    if (typeof st.setProperty === 'function') {
      st.setProperty('--vibe-rgb', pal.rgb);
      st.setProperty('--vibe-hex', pal.hex);
      st.setProperty('--vibe-deep-rgb', pal.deep);
      st.setProperty('--vibe-ink', pal.ink);
      st.setProperty('--vibe-text', pal.text || pal.hex);
    }
    if (document.body.dataset) document.body.dataset.vibe = 'on';
  }
  function clearAmbientArt() {
    ambientReqId++;
    activeAmbientUrl = '';
    applyAmbientPalette(null);
  }
  function extractAmbientPalette(rawUrl) {
    const sampleUrl = ambientSampleUrl(rawUrl);
    if (!sampleUrl) return Promise.resolve(null);
    if (ambientCache.has(sampleUrl)) return Promise.resolve(ambientCache.get(sampleUrl));
    if (ambientPending.has(sampleUrl)) return ambientPending.get(sampleUrl);
    if (typeof Image !== 'function' || typeof document === 'undefined' || typeof document.createElement !== 'function') {
      return Promise.resolve(null);
    }
    const job = new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      let done = false;
      const finish = (val) => {
        if (done) return;
        done = true;
        ambientPending.delete(sampleUrl);
        resolve(val);
      };
      const tid = setTimeout(() => finish(null), 4500);
      img.onload = () => {
        clearTimeout(tid);
        try {
          if (!ambientCanvas) {
            ambientCanvas = document.createElement('canvas');
            ambientCanvas.width = 16;
            ambientCanvas.height = 16;
          }
          const ctx = ambientCanvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) { finish(null); return; }
          ctx.clearRect(0, 0, 16, 16);
          ctx.drawImage(img, 0, 0, 16, 16);
          const data = ctx.getImageData(0, 0, 16, 16).data;
          const buckets = new Map();
          for (let i = 0; i < data.length; i += 4) {
            if (data[i + 3] < 180) continue;
            const r = data[i], g = data[i + 1], b = data[i + 2];
            const [h, s, l] = rgbToHsl(r, g, b);
            if (l < 0.09 || l > 0.92) continue;
            const weight = 0.22 + s * s * 4.6 + (1 - Math.abs(l - 0.5) * 1.35);
            const bin = Math.floor(h * 18) % 18;
            const cur = buckets.get(bin) || { w: 0, r: 0, g: 0, b: 0 };
            cur.w += weight; cur.r += r * weight; cur.g += g * weight; cur.b += b * weight;
            buckets.set(bin, cur);
          }
          let best = null;
          for (const b of buckets.values()) if (!best || b.w > best.w) best = b;
          let pal;
          if (!best || best.w <= 0) {
            pal = { rgb: '148,163,184', hex: '#cbd5e1', deep: '30,41,59', ink: '#081018', text: '#e2e8f0' };
          } else {
            const raw = [best.r / best.w, best.g / best.w, best.b / best.w];
            let [h, s, l] = rgbToHsl(raw[0], raw[1], raw[2]);
            if (s < 0.10) {
              pal = { rgb: '148,163,184', hex: '#cbd5e1', deep: '30,41,59', ink: '#081018', text: '#e2e8f0' };
            } else {
              s = Math.min(0.86, Math.max(0.46, s * 1.12));
              l = Math.min(0.60, Math.max(0.48, l));
              let [R, G, B] = hslToRgb(h, s, l);
              let lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
              if (lum < 0.24) {
                l = Math.min(0.62, l + 0.09);
                [R, G, B] = hslToRgb(h, Math.min(0.88, s), l);
                lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
              }
              const [dR, dG, dB] = hslToRgb(h, Math.min(0.75, s * 0.9), 0.16);
              const [tR, tG, tB] = hslToRgb(h, Math.min(0.92, Math.max(0.62, s)), Math.max(0.72, Math.min(0.82, l + 0.16)));
              const hex = '#' + [R, G, B].map((v) => v.toString(16).padStart(2, '0')).join('');
              const text = '#' + [tR, tG, tB].map((v) => v.toString(16).padStart(2, '0')).join('');
              pal = {
                rgb: R + ',' + G + ',' + B,
                hex,
                deep: dR + ',' + dG + ',' + dB,
                ink: lum > 0.44 ? '#06130d' : '#ffffff',
                text
              };
            }
          }
          if (ambientCache.size >= 160) {
            const oldest = ambientCache.keys().next().value;
            ambientCache.delete(oldest);
          }
          ambientCache.set(sampleUrl, pal);
          finish(pal);
        } catch (e) {
          finish(null);
        }
      };
      img.onerror = () => { clearTimeout(tid); finish(null); };
      img.src = sampleUrl;
    });
    ambientPending.set(sampleUrl, job);
    return job;
  }
  function warmAmbientArt(url) {
    if (!settings.vibe) return;
    const sampleUrl = ambientSampleUrl(url);
    if (!sampleUrl || ambientCache.has(sampleUrl) || ambientPending.has(sampleUrl)) return;
    extractAmbientPalette(url);
  }
  function setAmbientArt(url) {
    const clean = String(url || '').trim();
    const sameActive = clean && clean === activeAmbientUrl && typeof document !== 'undefined' && document.body && document.body.dataset && document.body.dataset.vibe === 'on';
    if (sameActive && settings.vibe) return;
    activeAmbientUrl = clean;
    if (!clean || !settings.vibe) {
      ambientReqId++;
      applyAmbientPalette(null);
      return;
    }
    const sampleUrl = ambientSampleUrl(clean);
    if (sampleUrl && ambientCache.has(sampleUrl)) {
      ambientReqId++;
      applyAmbientPalette(ambientCache.get(sampleUrl));
      return;
    }
    const req = ++ambientReqId;
    extractAmbientPalette(clean).then((pal) => {
      if (req !== ambientReqId || !settings.vibe) return;
      applyAmbientPalette(pal);
    });
  }
  function applyVibeSetting() {
    if (!settings.vibe) {
      ambientReqId++;
      applyAmbientPalette(null);
    } else if (activeAmbientUrl) {
      setAmbientArt(activeAmbientUrl);
    }
  }
  let syncDuelHover = null;
  let syncDuelLang = null;
  let syncArtistLang = null;

  /* ================= state ================= */

  function isMobileNoVolume() {
    try {
      if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
      return window.matchMedia('(hover: none) and (pointer: coarse), (max-width: 720px)').matches;
    } catch (e) { return false; }
  }
  const S = {
    genre:  LS.get('tl:genre', 'all'),
    era:    LS.get('tl:era', 'all'),
    vol:    isMobileNoVolume() ? 1 : LS.get('tl:vol', 0.8),
    muted:  isMobileNoVolume() ? false : LS.get('tl:muted', false),

    stage: 0,        // tahap ke-0..4 dalam sesi ini
    stages: [],      // hasil tiap tahap: {slug,title,artist,guesses,done,won}
    runDone: false,

    pool: [],
    song: null,      // entri katalog tahap berjalan
    meta: null,      // hasil resolve iTunes
    guesses: [],     // tebakan tahap berjalan
    done: false,
    won: false,
    startAt: 0,
    picked: null,
    loading: false,
    epoch: 0,        // penanda pemuatan, membatalkan request usang
    daily: null,
    challenge: null,
    runChallenge: null,
    custom: null     // mode artis kustom: {id,label,songs[]} -- null = mode katalog biasa
  };

  // Pilihan region & focus lama tidak lagi berlaku; statistik Western tetap memakai kunci gl.
  LS.del('tl:region');
  LS.del('tl:focus');
  S.genre = normalizeMulti(S.genre, GENRE_KEYS);
  S.era = normalizeMulti(S.era, ERA_KEYS);

  // Kombinasi filter memisahkan dua hal: sesi yang berjalan dan statistiknya.
  const filterKey = () => S.daily ? 'daily:' + S.daily.day
    : S.challenge ? 'challenge:' + S.challenge.id
    : S.runChallenge ? 'run:' + S.runChallenge.ids.join('-')
    : S.custom ? 'custom:' + S.custom.id
    : ('gl:' + S.genre + ':' + S.era);

  const stageDiffKey = (idx) => ORDER[Math.min(idx, ORDER.length - 1)];
  const stageBandIdx = (idx) => Math.min(idx, ORDER.length - 1);
  const D       = () => DIFFS[stageDiffKey(S.stage)];
  const ladder  = () => LADDER;
  const maxLen  = () => ladder()[TRIES - 1];
  const step    = () => Math.min(S.guesses.length, TRIES - 1);
  const limit   = () => ladder()[step()];
  const CLIP_STOPS = [0.06, 0.16, 0.32, 0.58, 1];
  const clipStop = (i, n) => (n === CLIP_STOPS.length ? CLIP_STOPS[i] : (i + 1) / n);
  const clipProgress = (t) => {
    const L = ladder(), n = L.length;
    if (!n || t <= 0) return 0;
    let prevT = 0, prevP = 0;
    for (let i = 0; i < n; i++) {
      const curT = L[i], curP = clipStop(i, n);
      if (t <= curT) {
        const ratio = Math.max(0, t - prevT) / Math.max(0.001, curT - prevT);
        return prevP + ratio * (curP - prevP);
      }
      prevT = curT; prevP = curP;
    }
    return 1;
  };
  const stageCount = () => S.daily ? 1 : S.runChallenge ? S.runChallenge.songs.length
    : (S.custom && S.custom.kind === 'spotify') ? Math.max(1, S.custom.rounds || S.custom.songs.length) : STAGES;
  const score   = () => S.stages.filter((x) => x && x.won).length;
  const gameMode = () => S.daily ? 'daily' : (S.challenge || S.runChallenge) ? 'challenge' : S.custom ? 'custom' : 'regular';
  function trackActivity(name, details = {}) {
    // Analytics must never interrupt a game (including with blockers enabled).
    try { window.PlayerAnalytics?.event(name, { mode: gameMode(), ...details }); } catch (e) {}
  }

  let sfxCtx = null;
  let sfxNoiseBuf = null;
  function getSfxNoiseBuffer(ctx) {
    if (sfxNoiseBuf && sfxNoiseBuf._ctx === ctx) return sfxNoiseBuf;
    const len = Math.max(1, Math.floor((ctx.sampleRate || 44100) * 0.35));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate || 44100);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    buf._ctx = ctx;
    sfxNoiseBuf = buf;
    return buf;
  }
  function schedulePopperSfx(ctx, now, scale, full) {
    const noiseBuf = typeof ctx.createBuffer === 'function' ? getSfxNoiseBuffer(ctx) : null;
    const pops = full
      ? [[0.00, 1.0, 245, 56], [0.068, 0.74, 215, 50]]
      : [[0.00, 0.72, 250, 62]];
    for (const [d, mult, f0, f1] of pops) {
      const t0 = now + d;
      // Crisp air-pressure pop thump
      const osc = ctx.createOscillator();
      const og = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f0, t0);
      osc.frequency.exponentialRampToValueAtTime(f1, t0 + 0.075);
      og.gain.setValueAtTime(0.0001, t0);
      og.gain.linearRampToValueAtTime(scale * 1.15 * mult, t0 + 0.004);
      og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.095);
      osc.connect(og); og.connect(ctx.destination);
      osc.start(t0); osc.stop(t0 + 0.11);
      // Filtered papery confetti-cannon burst
      if (noiseBuf && typeof ctx.createBufferSource === 'function' && typeof ctx.createBiquadFilter === 'function') {
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(1.05, t0);
        bp.frequency.setValueAtTime(2900, t0);
        bp.frequency.exponentialRampToValueAtTime(1050, t0 + 0.17);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t0);
        ng.gain.linearRampToValueAtTime(scale * 0.95 * mult, t0 + 0.005);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.19);
        src.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
        src.start(t0); src.stop(t0 + 0.21);
      }
    }
    if (full && noiseBuf && typeof ctx.createBufferSource === 'function' && typeof ctx.createBiquadFilter === 'function') {
      // Delicate paper flutter crackles + airy sparkle tail
      const crackles = [[0.11, 5200, 0.24], [0.165, 6400, 0.22], [0.225, 4800, 0.19], [0.29, 6900, 0.15]];
      for (const [d, freq, mult] of crackles) {
        const t0 = now + d;
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.setValueAtTime(2.6, t0);
        bp.frequency.setValueAtTime(freq, t0);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.0001, t0);
        ng.gain.linearRampToValueAtTime(scale * mult, t0 + 0.004);
        ng.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.036);
        src.connect(bp); bp.connect(ng); ng.connect(ctx.destination);
        src.start(t0, Math.random() * 0.18, 0.05);
      }
    }
  }
  function unlockSfx() {
    const Ctx = (typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext)) || null;
    if (!Ctx) return null;
    try {
      if (!sfxCtx) sfxCtx = new Ctx();
      if (sfxCtx.state === 'suspended') sfxCtx.resume().catch(() => {});
      return sfxCtx;
    } catch (e) {
      return null;
    }
  }
  function haptic(pattern) {
    if (!settings.sfx || S.muted) return;
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(pattern);
      }
    } catch (e) {}
  }
  function playSfx(kind) {
    if (!settings.sfx || S.muted || !(S.vol > 0)) return;
    if (kind === 'win' || kind === 'fanfare' || kind === 'achievement') haptic([16, 26, 22]);
    else if (kind === 'popper') haptic(14);
    else if (kind === 'popper_mini') {}
    else if (kind === 'near') haptic([10, 22, 10]);
    else haptic([28, 22, 28]);
    const ctx = unlockSfx();
    if (!ctx) return;
    const schedule = () => {
      try {
        const now = ctx.currentTime;
        const gainScale = Math.min(0.20, Math.max(0.03, 0.16 * S.vol));
        if (kind === 'popper' || kind === 'popper_mini') {
          schedulePopperSfx(ctx, now, Math.min(0.24, Math.max(0.04, 0.20 * S.vol)), kind === 'popper');
          return;
        }
        const notes = kind === 'achievement'
          ? [
              [523.25, 0.00, 0.20, 'triangle', 0.90],
              [659.25, 0.06, 0.22, 'triangle', 0.92],
              [783.99, 0.12, 0.26, 'sine', 0.95],
              [1046.50, 0.18, 0.50, 'sine', 1.00],
              [1567.98, 0.21, 0.44, 'sine', 0.48],
              [2093.00, 0.25, 0.38, 'sine', 0.26]
            ]
          : kind === 'fanfare'
          ? [[523.25, 0, 0.14, 'triangle'], [659.25, 0.08, 0.15, 'triangle'], [783.99, 0.16, 0.18, 'triangle'], [1046.5, 0.24, 0.30, 'sine']]
          : kind === 'win'
          ? [[523.25, 0, 0.12, 'triangle'], [659.25, 0.07, 0.14, 'triangle'], [783.99, 0.14, 0.24, 'sine']]
          : kind === 'near'
          ? [[440, 0, 0.11, 'sine'], [554.37, 0.07, 0.14, 'sine']]
          : [[293.66, 0, 0.09, 'triangle'], [220, 0.065, 0.15, 'triangle']];
        for (const [freq, delay, dur, type, mult] of notes) {
          const osc = ctx.createOscillator();
          const g = ctx.createGain();
          osc.type = type;
          osc.frequency.setValueAtTime(freq, now + delay);
          g.gain.setValueAtTime(0.0001, now + delay);
          g.gain.linearRampToValueAtTime(gainScale * (mult || 1), now + delay + 0.014);
          g.gain.exponentialRampToValueAtTime(0.0001, now + delay + dur);
          osc.connect(g);
          g.connect(ctx.destination);
          osc.start(now + delay);
          osc.stop(now + delay + dur + 0.02);
        }
      } catch (e) {}
    };
    if (ctx.state === 'suspended') ctx.resume().then(schedule).catch(() => {});
    else schedule();
  }

  /* Tactile Visual FX Helpers (honors settings.anim & body[data-anim="off"]) */
  function uiAnimOn() {
    return settings.anim !== false && !(document.body && document.body.dataset && document.body.dataset.anim === 'off');
  }
  function triggerUiFx(el, cls, ms = 560) {
    if (!el || !el.classList || !uiAnimOn()) return;
    if (typeof el.classList.contains !== 'function' || el.classList.contains(cls)) {
      el.classList.remove(cls);
      void el.offsetWidth;
    }
    el.classList.add(cls);
    clearTimeout(el._fxTid);
    el._fxTid = setTimeout(() => { if (el.classList) el.classList.remove(cls); }, ms);
  }
  function popUiFloat(anchor, text, kind) {
    if (!anchor || !uiAnimOn() || typeof document.createElement !== 'function') return;
    const tag = document.createElement('span');
    tag.className = 'mg-float-pop is-' + (kind || 'win');
    tag.textContent = text;
    if (typeof anchor.appendChild === 'function') anchor.appendChild(tag);
    setTimeout(() => { if (typeof tag.remove === 'function') tag.remove(); }, 820);
  }
  function spawnUiSparks(anchor, palette) {
    if (!anchor || !uiAnimOn() || typeof document.createElement !== 'function') return;
    if (typeof playSfx === 'function') playSfx('popper_mini');
    if (typeof anchor._sparkStop === 'function') anchor._sparkStop();
    const cv = document.createElement('canvas');
    const ctx = cv && typeof cv.getContext === 'function' ? cv.getContext('2d') : null;
    if (!ctx || typeof requestAnimationFrame !== 'function') return;
    const isMob = typeof window !== 'undefined' && window.innerWidth <= 640;
    const CW = 260, CH = 220;
    const dpr = Math.min((typeof window !== 'undefined' && window.devicePixelRatio) || 1, isMob ? 1.5 : 2);
    cv.className = 'mg-sparks-canvas';
    cv.setAttribute('aria-hidden', 'true');
    cv.width = Math.round(CW * dpr);
    cv.height = Math.round(CH * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (typeof anchor.appendChild === 'function') anchor.appendChild(cv);

    const colors = palette || ['#25e07d', '#58ffad', '#ffd06b', '#38bdf8', '#fde047'];
    const count = isMob ? 14 : 18;
    const cx = CW * 0.5, cy = CH * 0.5;
    const parts = [];
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.28;
      const spd = 2.8 + Math.random() * 3.1;
      parts.push({
        x: cx, y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 1.55,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.24,
        ribbon: i % 2 === 0,
        r: i % 2 === 0 ? 4.4 : 2.9,
        h: 9.8,
        c: colors[i % colors.length]
      });
    }

    const DUR = 760;
    let rafId = 0, alive = true, t0 = 0, prev = 0;
    const cleanup = () => {
      if (!alive) return;
      alive = false;
      if (rafId && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      rafId = 0;
      if (anchor._sparkStop === cleanup) anchor._sparkStop = null;
      if (typeof cv.remove === 'function') cv.remove();
    };
    anchor._sparkStop = cleanup;

    const frame = (ts) => {
      if (!alive) return;
      if ((typeof document !== 'undefined' && document.hidden) || ('isConnected' in cv && !cv.isConnected)) { cleanup(); return; }
      if (!t0) { t0 = ts; prev = ts; }
      const elapsed = ts - t0;
      if (elapsed >= DUR) { cleanup(); return; }
      const dt = Math.min(34, Math.max(4, ts - prev)) / 16.667;
      prev = ts;
      const drag = Math.pow(0.932, dt);
      const alpha = elapsed < 75 ? (elapsed / 75) : (elapsed > 420 ? Math.max(0, 1 - (elapsed - 420) / (DUR - 420)) : 1);

      ctx.clearRect(0, 0, CW, CH);
      ctx.globalAlpha = alpha;
      for (let i = 0; i < parts.length; i++) {
        const p = parts[i];
        p.vx *= drag;
        p.vy = p.vy * drag + 0.13 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.rot += p.vr * dt;
        ctx.fillStyle = p.c;
        if (p.ribbon) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.rot);
          ctx.fillRect(-p.r * 0.5, -p.h * 0.5, p.r, p.h);
          ctx.restore();
        } else {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(frame);
    };
    rafId = requestAnimationFrame(frame);
  }

  /* ================= katalog & pencarian ================= */

  // Lazy getter untuk .nt, .na, .hay & .slug menunda panggilan norm() saat boot awal halaman.
  class SongEntry {
    constructor(s, i) {
      this.i = i;
      this.title = s[0];
      this.artist = s[1];
      this.tier = s[2];
      this.region = s[3];
      this.genre = s[4] || 'lain';
      this.year = s[5] || 0;
      this.art = s[6] || '';
      this.trackId = s[7] || null;
      this._nt = null;
      this._na = null;
      this._hay = null;
      this._slug = null;
    }
    get nt() {
      return this._nt !== null ? this._nt : (this._nt = norm(this.title));
    }
    get na() {
      return this._na !== null ? this._na : (this._na = norm(this.artist));
    }
    get hay() {
      if (this._hay !== null) return this._hay;
      const nt = this.nt, na = this.na;
      return (this._hay = nt && na ? nt + ' ' + na : (nt || na));
    }
    set hay(v) { this._hay = v; }
    get slug() {
      return this._slug !== null ? this._slug : (this._slug = this.hay.replace(/ /g, '-'));
    }
    set slug(v) { this._slug = v; }
  }

  const ALL = [];
  let catalogHydrated = false;
  let songsLoadPromise = null;
  const onCatalogHydrate = [];

  function hydrateCatalog() {
    if (catalogHydrated) return ALL;
    const raw = (typeof window !== 'undefined' && Array.isArray(window.SONGS)) ? window.SONGS : [];
    if (!raw.length) return ALL;
    const isStudio = window.RecordingPolicy.isStudio;
    for (let idx = 0; idx < raw.length; idx++) {
      const s = raw[idx];
      if (s[3] === 'gl' && isStudio(s[0])) ALL.push(new SongEntry(s, ALL.length));
    }
    catalogHydrated = true;
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function' && ALL.length > 500) {
      let warmIdx = 0;
      const warmChunk = (deadline) => {
        const end = Math.min(ALL.length, warmIdx + 1500);
        while (warmIdx < end && (!deadline || deadline.timeRemaining() > 3)) {
          ALL[warmIdx++].hay;
        }
        if (warmIdx < ALL.length) window.requestIdleCallback(warmChunk, { timeout: 2500 });
      };
      window.requestIdleCallback(warmChunk, { timeout: 1500 });
    }
    while (onCatalogHydrate.length) {
      const fn = onCatalogHydrate.shift();
      try { fn(); } catch (e) {}
    }
    return ALL;
  }

  const lazyScriptPromises = Object.create(null);
  function ensureLazyScript(relPath, isReady) {
    if (isReady()) return Promise.resolve(true);
    if (lazyScriptPromises[relPath]) return lazyScriptPromises[relPath];
    if (typeof document === 'undefined' || !document.head) return Promise.resolve(false);
    lazyScriptPromises[relPath] = new Promise((resolve) => {
      const sc = document.createElement('script');
      sc.src = (typeof location !== 'undefined' && location.protocol === 'file:') ? relPath : ('/' + relPath);
      sc.async = true;
      sc.onload = () => resolve(isReady());
      sc.onerror = () => { delete lazyScriptPromises[relPath]; resolve(false); };
      document.head.appendChild(sc);
    });
    return lazyScriptPromises[relPath];
  }
  function ensureDuelDataLoaded() {
    return ensureLazyScript('duel-streams-v1.js', () => typeof window !== 'undefined' && Boolean(window.DUEL_STREAMS_V1));
  }
  function ensureDailyHubDataLoaded() {
    return ensureLazyScript('daily-hub-data.js', () => typeof window !== 'undefined' && Boolean(window.TUNEUP_DAILY_HUB_DATA));
  }
  function ensureScoreCardLoaded() {
    return ensureLazyScript('score-card.js', () => typeof window !== 'undefined' && Boolean(window.TuneUpCard));
  }
  function ensurePartyLoaded() {
    return ensureLazyScript('party.js', () => typeof window !== 'undefined' && Boolean(window.TuneUpParty));
  }

  async function shareScoreCard(payload) {
    const ok = await ensureScoreCardLoaded();
    if (!ok || typeof window === 'undefined' || !window.TuneUpCard || typeof window.TuneUpCard.shareOrSave !== 'function') {
      toast(I18N ? tr('toastCardFailed') : 'Could not create score card.');
      return 'failed';
    }
    try {
      const res = await window.TuneUpCard.shareOrSave(payload || {});
      if (res === 'shared') {
        toast(I18N ? tr('toastCardShared') : 'Score card shared!');
        trackActivity('score_card_share', { mode: (payload && payload.kind) || gameMode() });
      } else if (res === 'downloaded') {
        toast(I18N ? tr('toastCardSaved') : 'Score card saved!');
        trackActivity('score_card_save', { mode: (payload && payload.kind) || gameMode() });
      }
      return res;
    } catch (e) {
      toast(I18N ? tr('toastCardFailed') : 'Could not create score card.');
      return 'failed';
    }
  }

  async function openPartyRoom(roomCode, opts = {}) {
    const ok = await ensurePartyLoaded();
    if (!ok || typeof window === 'undefined' || !window.TuneUpParty) {
      toast('Could not load Live Party.');
      return false;
    }
    window.TuneUpParty.open(roomCode || '', opts);
    return true;
  }

  function ensureSongsLoaded() {
    if (catalogHydrated || (typeof window !== 'undefined' && Array.isArray(window.SONGS) && window.SONGS.length)) {
      hydrateCatalog();
      return ensureDuelDataLoaded().then(() => ALL);
    }
    if (songsLoadPromise) return songsLoadPromise;
    if (typeof document === 'undefined' || !document.head) return Promise.resolve(ALL);
    const duelP = ensureDuelDataLoaded();
    const songsP = new Promise((resolve) => {
      const sc = document.createElement('script');
      sc.src = (typeof location !== 'undefined' && location.protocol === 'file:') ? 'songs.js?v=118' : '/songs.js?v=118';
      sc.async = true;
      sc.onload = () => { hydrateCatalog(); resolve(ALL); };
      sc.onerror = () => { songsLoadPromise = null; resolve(ALL); };
      document.head.appendChild(sc);
    });
    songsLoadPromise = Promise.all([songsP, duelP]).then(() => ALL);
    return songsLoadPromise;
  }

  hydrateCatalog();


  // Cari entri lagu dari slug. Di mode kustom, lagu artis didahulukan -- lagu
  // itu membawa meta iTunes yang sudah diambil (.pre), jadi tak perlu resolve ulang.
  function findSong(sl) {
    if (S.daily) { const d = S.daily.songs.find((s) => s.slug === sl); if (d) return d; }
    if (S.custom) { const c = S.custom.songs.find((s) => s.slug === sl); if (c) return c; }
    return ALL.find((s) => s.slug === sl) || null;
  }

  // Mode Classic dikhususkan untuk lagu berbahasa Inggris (lagu non-Inggris seperti Spanyol/Latin,
  // K-pop Korea, J-pop Jepang, Hindi/Bollywood, Prancis, & Jerman tetap tersedia di By Artist,
  // Playlist, Music Duel, Artist Detective, dan Daily Hub).
  const CLASSIC_NON_ENGLISH_ARTISTS = new Set([
    // Spanyol / Latin
    'Bad Bunny', 'Karol G', 'Feid', 'Peso Pluma', 'Fuerza Regida', 'Anuel AA', 'Myke Towers',
    'Rauw Alejandro', 'J Balvin', 'Ozuna', 'Maluma', 'Farruko', 'Don Omar', 'Bizarrap',
    'Daddy Yankee', 'Luis Fonsi', 'ROSALÍA', 'Los del Río',
    // Hindi / Bollywood
    'Arijit Singh', 'Shreya Ghoshal', 'Pritam', 'A.R. Rahman',
    // Korea / K-pop
    '(G)I-DLE', '2NE1', 'aespa', 'BABYMONSTER', 'BIGBANG', 'BLACKPINK', 'BTS', 'DAY6',
    'ENHYPEN', 'EXO', 'FIFTY FIFTY', "Girls' Generation", 'iKON', 'ILLIT', 'ITZY', 'IU',
    'IVE', 'JENNIE', 'Jimin', 'JISOO', 'Jung Kook', 'LE SSERAFIM', 'LISA', 'NewJeans',
    'PSY', 'Red Velvet', 'SEVENTEEN', 'SHINee', 'Stray Kids', 'Super Junior',
    'Taeyang', 'TOMORROW X TOGETHER', 'TWICE', 'V',
    // Jepang / J-pop
    'Creepy Nuts', 'Fujii Kaze', 'imase', 'Kenshi Yonezu', 'RADWIMPS', 'YOASOBI',
    // Prancis / Jerman
    'Aya Nakamura', 'Edith Piaf', 'Indila', 'Stromae', 'Rammstein', 'Klangkarussell',
    // Artis dwibahasa yang mayoritas katalognya berbahasa Spanyol (hanya single 100% Inggris yang lolos)
    'Shakira', 'Enrique Iglesias'
  ]);
  const CLASSIC_ENGLISH_ALLOW = {
    'BTS': new Set(['Dynamite', 'Butter', 'Permission to Dance']),
    'Jung Kook': new Set(['Seven', 'Standing Next to You', '3D', 'Dreamers (Music from the FiFA World Cup Qatar 2022 Official Soundtrack)']),
    'Jimin': new Set(['Who']),
    'LISA': new Set(['MONEY', 'Rockstar', 'Moonlit Floor', 'New Woman (feat. ROSALÍA)', 'Born Again (feat. Doja Cat & RAYE)', 'FXCK UP THE WORLD (feat. Future)', 'Dream', 'Leave With Me', 'Goals']),
    'JENNIE': new Set(['Mantra', 'You & Me', 'Handlebars', 'Love Hangover', 'ZEN', 'Damn Right', 'start a war', 'twin', 'FALLEN ANGEL', 'Slow Motion', 'HEAVEN']),
    'V': new Set(['Sweet Night', 'Slow Dancing', 'FRI(END)S', 'Rainy Days', 'For Us', 'Winter Bear', 'Winter Ahead']),
    'TWICE': new Set(['The Feels', 'MOONLIGHT SUNRISE', 'I GOT YOU', 'Strategy']),
    'LE SSERAFIM': new Set(['Perfect Night']),
    'aespa': new Set(['Better Things', "Life's Too Short", 'Hold On Tight']),
    'BLACKPINK': new Set(['Bet You Wanna (feat. Cardi B)', 'Typa Girl', 'Crazy Over You', 'THE GIRLS (BLACKPINK THE GAME OST)']),
    'Shakira': new Set([
      'Whenever, Wherever', "Hips Don't Lie", 'Waka Waka', 'She Wolf', 'Try Everything',
      'Beautiful Liar', 'Underneath Your Clothes', "Can't Remember to Forget You (feat. Rihanna) [Album]",
      'Objection (Tango)', "Don't Wait Up", 'Empire', 'Gypsy', 'Give It Up to Me (feat. Lil Wayne)',
      'Did It Again', "DON'T YOU WORRY", 'GIRL LIKE ME', 'Dare (La La La)',
      'La La La (Brazil 2014) [feat. Carlinhos Brown]', 'Zoo', 'Addicted to You',
      'When a Woman', 'The One', 'Poem to a Horse', 'Ready for the Good Times', 'Rules', 'Fool',
      'Spy (feat. Wyclef Jean)', 'Men In This Town', 'Why Wait', 'Coconut Tree',
      'What We Said (Comme moi) [feat. MAGIC!] [English Version]'
    ]),
    'Enrique Iglesias': new Set([
      'Hero', 'Escape', 'Be with You', 'Bailamos', 'Rhythm Divine', 'I Like It (feat. Pitbull)',
      "Tonight (I'm Lovin' You) [feat. Ludacris & DJ Frank E]", 'Heartbeat (feat. Nicole Scherzinger)',
      'Dirty Dancer (feat. Usher)', "Takin' Back My Love (feat. Ciara)", 'Do You Know? (The Ping Pong Song)',
      'Could I Have This Kiss Forever (feat. Whitney Houston)', 'Tired of Being Sorry', "Somebody's Me",
      'Addicted', 'Turn the Night Up', "Don't Turn Off the Lights", 'There Goes My Baby (feat. Flo Rida)',
      'One Day at a Time (feat. Akon)', 'Why Not Me?', 'Maybe', 'You and I', 'Love to See You Cry',
      'Only a Woman', 'Beautiful (feat. Kylie Minogue)', 'I Will Survive', 'If the World Crashes Down',
      'Heartbreaker', 'Coming Home', 'Sad Eyes', "I'm Your Man", "California Callin'", 'She Be the One',
      'One Night Stand', 'Space in My Heart', 'Heart Attack', 'UNWELL', "I'm a Freak (feat. Pitbull)",
      'Let Me Be Your Lover (feat. Pitbull) [English Version]', 'Love 4 Fun'
    ])
  };
  const CLASSIC_NON_ENGLISH_EXACT = {
    'wave to earth': new Set(['love.']),
    'Kali Uchis': new Set(['telepatía', 'Igual Que Un Ángel', 'fue mejor', 'Muñekita', 'Nuestro Planeta (feat. Reykon)', 'Te Mata']),
    'Måneskin': new Set(['ZITTI E BUONI', 'CORALINE', 'MAMMAMIA']),
    'The Marías': new Set(['Lejos de Ti', 'Cariño', 'Ojos Tristes', 'Ay No Puedo', 'Basta Ya', 'Un Millón', 'Déjate Llevar', 'Hable con Ella']),
    'Cuco': new Set(['Lo Que Siento', 'Amor De Siempre', 'Piel Canela', 'Mi Infinita', 'Decir Adios', 'Fin Del Mundo', 'Si Me Voy (feat. The Marias)', 'Para Ti', 'Mi Querido, Mi Viejo, Mi Amigo', 'Llorar', 'Sin Un Corazón', 'Adios Adios', 'La Negra Tomasa']),
    'Omar Apollo': new Set(['Hecho para ti', 'En El Olvido', 'Frío', 'Amor Malo', 'Pedro', 'Dos Uno Nueve (219)']),
    'Selena Gomez': new Set(['Baila Conmigo', 'Dámelo To’ (feat. Myke Towers)', 'De Una Vez', 'Buscando Amor', 'Adiós', 'Vicio']),
    'Camila Cabello': new Set(['Mi Persona Favorita', 'Hasta Los Dientes', 'Ambulancia', 'La Buena Vida', 'Lola (feat. Yotuel)']),
    'Pitbull': new Set(['No Lo Trates', 'Bon, Bon', 'Maldito Alcohol', 'Imagínate', 'Como Yo Le Doy (feat. Don Miguelo)', 'El Taxi (feat. Sensato & Osmani Garcia)', "Echa pa'lla (Manos Pa'rriba)", "Guantanamera (She's Hot)", 'Piensas (Dile la Verdad) [feat. Gente de Zona]', 'Café Con Leche', 'Hoy Se Bebe (feat. Farruko)', 'Ay Chico (Lengua Afuera)', 'Quiero Saber (feat. Prince Royce & Ludacris)', 'Culo', 'Muévelo Loca Boom Boom', 'Cantaré (feat. Lenier)']),
    'DJ Snake': new Set(['Taki Taki (feat. Selena Gomez, Ozuna & Cardi B)', 'Loco Contigo', 'Fuego (feat. Tainy)', 'Guddi Riddim (feat. Nooran Sisters)', 'Disco Maghreb', 'Ocho Cinco (feat. Yellow Claw)']),
    'Major Lazer': new Set(['pAPi wiTH tOKisCha', 'Que Calor (feat. J Balvin & El Alfa)', 'Buscando Huellas (feat. J Balvin & Sean Paul)', 'Sua Cara (feat. Anitta & Pabllo Vittar)', 'Diplomático (feat. Guaynaa)', 'QueLoQue (feat. Paloma Mami)']),
    'Celine Dion': new Set(['Pour que tu m’aimes encore', 'Bonjour, Pardon, Merci', 'Encore un soir', 'On ne change pas', 'Je sais pas', 'Les Cloches du Hameau', 'Ave Maria', 'Adeste Fideles (O Come All Ye Faithful)']),
    'Christina Aguilera': new Set(['Pero Me Acuerdo de Tí', 'Santo', 'Cuando Me Dé la Gana', 'Ven Conmigo (Solamente Tú)', 'Primer Amor Interlude', 'La Reina', 'Desnudate', 'Contigo en la Distancia', 'Ya Llegué', 'Somos Nada', 'Genio Atrapado', 'Por Siempre Tú', 'El Beso del Final', 'Te Deseo Lo Mejor', 'Como Yo', 'Falsas Esperanzas']),
    'Nelly Furtado': new Set(['Fotografía', 'Forca', 'Manos al Aire', 'No Hay Igual', 'GALA Y DALÍ', 'Corazón', 'Te Busque (feat. Juanes)', 'Más', 'Fuerte (feat. Concha Buika)', 'Bajo Otra Luz (feat. Julieta Venegas & Mala Rodríguez)']),
    'Linda Ronstadt': new Set(['Los Laureles', 'Por un Amor', 'Tú Solo Tú', 'Y Ándale', 'Hay Unos Ojos', 'La Charreada', 'La Cigarra', 'Corrido de Canenea', 'Rogaciano El Huapanguero', 'Dos Arbolitos', 'La Calandria', 'El Crucifijo De Piedra (2016 Remastered)', 'La Barca de Guaymas', 'El Sol Que Tú Eres', 'Lago Azul (Blue Bayou) [Bonus Track]', 'Mi Ranchito (2016 Remastered)', 'Corrido DeCananea', 'Adiós (feat. Aaron Neville)', 'Siempre Hace Frío (2016 Remastered)', 'Lo Siento Mi Vida', 'La Mariquita (2016 Remastered)', 'Ta Ta Dios (2016 Remastered)', 'El Toro Relajo (The Troublesome Bull) [2016 Remastered]', 'Palomita De Ojos Negros (2016 Remastered)', 'Gritenme Piedras Del Campo (2016 Remastered)']),
    'Drake': new Set(['Gently (feat. Bad Bunny)']),
    'Halsey': new Set(["SUGA's Interlude"]),
    'Flo Rida': new Set(['Hola (feat. Maluma)']),
    'Jason Derulo': new Set(['Mamacita (feat. Farruko)']),
    'Khalid': new Set(['Otra Noche Sin Ti']),
    'boy pablo': new Set(['vamos a la playa']),
    'Two Door Cinema Club': new Set(['Je Viens De La']),
    'Lady Gaga': new Set(['La Vie En Rose']),
    'Michael Buble': new Set(['La vie en rose (feat. Cécile McLorin Salvant)']),
    'Cyndi Lauper': new Set(['La Vie en Rose']),
    'Jeff Buckley': new Set(["Je N'en Connais Pas La Fin"]),
    'Grouplove': new Set(['Je Pense Toujours a Toi (Bonus Track)']),
    'David Guetta': new Set(['Para que te quedes (feat. J Balvin)']),
    'Tiesto': new Set(['Baila Conmigo', 'CONTIGO']),
    'Akon': new Set(['Cómo No (feat. Becky G)', 'Te Quiero Amar']),
    'Fifth Harmony': new Set(['Por Favor', 'Eres Tú (Who Are You)', 'Tú Eres Lo Que Yo Quiero (Better Together)', 'Que el Corazón No Hable por Mi (Leave My Heart Out of This)', "Que Bailes Conmigo Hoy (Don't Wanna Dance Alone)"]),
    'Gorillaz': new Set(['Latin Simone (Que Pasa Contigo)', 'Désolé (feat. Fatoumata Diawara)']),
    'Jose Gonzalez': new Set(['En Stund På Jorden', 'U / Rawls Slöja']),
    'Lorde': new Set(['Te Ao Mārama / Solar Power']),
    'Ben E. King': new Set(['Bésame Mucho']),
    'Tory Lanez': new Set(['Pa Mí']),
    'Cardi B': new Set(['Puntería']),
    '50 Cent': new Set(['Háblame Bajito']),
    'Snoop Dogg': new Set(['Qué Maldición']),
    'Sean Paul': new Set(['Niña Bonita', 'KÁRMIKA']),
    'T-Pain': new Set(['Imagínate']),
    'The Walkmen': new Set(['Dónde Está La Playa']),
    'Spice Girls': new Set(['Seremos 1 Los 2 (Versión En Español)'])
  };
  const CLASSIC_NON_ENGLISH_TITLE_RE = /[\u0400-\u04FF\u0590-\u05FF\u0600-\u06FF\u0900-\u097F\u0E00-\u0E7F\u1100-\u11FF\u3040-\u30FF\u3130-\u318F\u3400-\u9FFF\uAC00-\uD7AF]|(?:[¿¡]|vers[ií][oó]n en espa[nñ]ol|\b(?:despacito|macarena|b[eé]same mucho|cantique de no[eë]l|adi[oó]s amigos|el ma[nñ]ana)\b)/i;
  const CLASSIC_HOLIDAY_RE = /\b(mistletoe|santa baby|santa claus|jingle bell|silent night|frosty the snowman|rudolph|deck the halls|sleigh ride|silver bells|little drummer boy|o holy night|winter wonderland|holly jolly|white christmas|feliz navidad|merry little christmas|christmas tree|christmas song|christmas time|blue christmas|carol of the bells|beginning to look a lot like christmas|underneath the tree|santa tell me|all i want for christmas|last christmas|do they know it's christmas|happy xmas|wonderful christmastime|like it'?s christmas|cozy little christmas|this christmas|christmas eve|merry christmas|first no[eë]l|rockin'? around the christmas|mr\.?\s*grinch)\b/i;

  function isClassicEnglishSong(s) {
    if (!s) return false;
    const artist = s.artist || '';
    const title = s.title || '';
    if (CLASSIC_NON_ENGLISH_ARTISTS.has(artist)) {
      const allow = CLASSIC_ENGLISH_ALLOW[artist];
      if (!allow || !allow.has(title)) return false;
    }
    const ex = CLASSIC_NON_ENGLISH_EXACT[artist];
    if (ex && ex.has(title)) return false;
    if (CLASSIC_NON_ENGLISH_TITLE_RE.test(title)) return false;
    return true;
  }

  // Artis US Country regional dipisahkan dari Classic default "All genres" agar tidak menyulitkan pemain global;
  // tetap muncul jika memilih genre "Other" atau mode By Artist.
  const CLASSIC_DEFAULT_SKIP_COUNTRY = new Set([
    'Morgan Wallen', 'Luke Combs', 'Zach Bryan', 'Chris Stapleton', 'Luke Bryan',
    'Darius Rucker', 'Kacey Musgraves', 'Kenny Rogers', 'Dolly Parton'
  ]);

  // lagu yang lolos filter pemain, tanpa memandang tingkat kesulitan
  function filtered() {
    if (S.custom) return S.custom.songs;
    const gList = parseMulti(S.genre, GENRE_KEYS);
    const eList = parseMulti(S.era, ERA_KEYS);
    const gSet = gList.length ? new Set(gList) : null;
    return ALL.filter((s) =>
      isClassicEnglishSong(s) &&
      !CLASSIC_HOLIDAY_RE.test(s.title) &&
      (!gSet ? !CLASSIC_DEFAULT_SKIP_COUNTRY.has(s.artist) : gSet.has(s.genre)) &&
      (!eList.length || eList.some((ek) => ERAS[ek].hit(s.year))));
  }

  function computePoolForStage(stageIdx) {
    if (S.daily) return { pool: (S.daily.songs || []).slice(), tierWidened: false };
    // Mode kustom: kumpulannya adalah seluruh lagu artis yang diambil, tanpa tier.
    if (S.custom) return { pool: (S.custom.songs || []).slice(), tierWidened: false };
    // Wilayah, genre, dan era adalah pilihan sadar pemain -- tidak pernah
    // dilonggarkan. Hanya rentang tier tahap ini yang dilebarkan kalau
    // lagu yang cocok terlalu sedikit.
    const base = filtered();
    const diff = DIFFS[stageDiffKey(stageIdx)];
    const tiers = diff.tiers;
    const lo0 = Math.min.apply(null, tiers), hi0 = Math.max.apply(null, tiers);
    let pool = [], spread = 0;
    while (spread <= 4) {
      pool = base.filter((s) => s.tier >= lo0 - spread && s.tier <= hi0 + spread);
      if (pool.length >= 12) break;
      spread++;
    }
    if (!pool.length) pool = base.slice();

    pool.sort((a, b) => a.slug < b.slug ? -1 : 1); // urutan stabil, tak tergantung urutan file
    return { pool, tierWidened: spread > 0 && base.length > 0 };
  }

  function buildPool() {
    const res = computePoolForStage(S.stage);
    S.pool = res.pool;
    S.tierWidened = res.tierWidened;
  }

  const ED_R0 = new Uint8Array(64);
  const ED_R1 = new Uint8Array(64);
  const ED_R2 = new Uint8Array(64);
  function editDist(a, b, maxD) {
    const la = a.length, lb = b.length;
    if (la === lb && a === b) return 0;
    if (Math.abs(la - lb) > maxD) return maxD + 1;
    if (la === 0) return lb;
    if (lb === 0) return la;
    if (lb >= 64) return maxD + 1;
    let pprev = ED_R0, prev = ED_R1, curr = ED_R2;
    for (let j = 0; j <= lb; j++) prev[j] = j;
    for (let i = 1; i <= la; i++) {
      curr[0] = i;
      const ca = a.charCodeAt(i - 1);
      let rowMin = i;
      for (let j = 1; j <= lb; j++) {
        const cb = b.charCodeAt(j - 1);
        const cost = ca === cb ? 0 : 1;
        let v = prev[j] + 1;
        const ins = curr[j - 1] + 1;
        if (ins < v) v = ins;
        const sub = prev[j - 1] + cost;
        if (sub < v) v = sub;
        if (i > 1 && j > 1 && ca === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === cb) {
          const tr = pprev[j - 2] + 1;
          if (tr < v) v = tr;
        }
        curr[j] = v;
        if (v < rowMin) rowMin = v;
      }
      if (rowMin > maxD) return maxD + 1;
      const tmp = pprev; pprev = prev; prev = curr; curr = tmp;
    }
    return prev[lb];
  }

  function fuzzyMatchScore(toks, qCompact, item) {
    if (!item.words) {
      item.words = item.hay ? item.hay.split(' ') : [];
      item.compact = item.hay ? item.hay.replace(/ /g, '') : '';
    }
    const words = item.words;
    if (!words.length) return -1;
    if (toks.length === 1 && qCompact.length >= 6 && item.compact.indexOf(qCompact) >= 0) {
      return 0.5;
    }
    let total = 0;
    const maxTotal = Math.min(3, Math.max(1, Math.ceil(qCompact.length / 4)));
    for (let ti = 0; ti < toks.length; ti++) {
      const t = toks[ti];
      const tl = t.length;
      const maxD = tl >= 6 ? 2 : tl >= 3 ? 1 : 0;
      let best = 99;
      for (let wi = 0; wi < words.length; wi++) {
        const w = words[wi];
        if (w.startsWith(t)) { best = 0; break; }
        if (tl >= 3 && w.indexOf(t) >= 0) {
          if (0.25 < best) best = 0.25;
          continue;
        }
        if (maxD === 0) continue;
        if (tl === 3 && w.charCodeAt(0) !== t.charCodeAt(0)) continue;
        const wl = w.length;
        const diff = wl - tl;
        if (diff >= -maxD && diff <= maxD) {
          const d = editDist(t, w, maxD);
          if (d <= maxD && d < best) best = d;
        } else if (wl > tl + maxD && tl >= 4) {
          const d = editDist(t, w.slice(0, tl), 1);
          if (d <= 1 && (d + 0.25) < best) best = d + 0.25;
        }
      }
      if (best > maxD) return -1;
      total += best;
      if (total > maxTotal) return -1;
    }
    return total;
  }

  let dailySearchDay = '', dailySearchList = null;
  function searchIndex(q) {
    const nq = norm(q);
    if (!nq) return [];
    const toks = nq.split(' ');
    const singleTok = toks.length === 1;
    const tok0 = toks[0];
    let list;
    if (S.custom) {
      list = S.custom.songs;
    } else if (S.daily) {
      if (dailySearchDay !== S.daily.day || !dailySearchList) {
        dailySearchDay = S.daily.day;
        dailySearchList = [...new Map([...ALL, ...S.daily.songs].map((s) => [s.slug, s])).values()];
      }
      list = dailySearchList;
    } else {
      list = ALL;
    }
    // 7 bucket skor eksak (0, 0.5, 1, 2, 2.2, 2.4, 3) x 5 tier = 35 bucket.
    // Menghindari sort 30.000+ lagu saat mengetik 1 huruf sambil menjaga urutan identik.
    const buckets = new Array(35);
    const SC_BY_BUCKET = [0, 0.5, 1, 2, 2.2, 2.4, 3];
    let exactCount = 0;
    let topExactCount = 0;
    let hasArtistExact = false;
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      const hay = s.hay;
      if (singleTok) {
        if (hay.indexOf(tok0) < 0) continue;
      } else {
        let allHit = true;
        for (let k = 0; k < toks.length; k++) {
          if (hay.indexOf(toks[k]) < 0) { allHit = false; break; }
        }
        if (!allHit) continue;
      }
      const nt = s.nt !== undefined ? s.nt : (s._nt !== undefined ? s._nt : (s._nt = norm(s.title)));
      const na = s.na !== undefined ? s.na : (s._na !== undefined ? s._na : (s._na = norm(s.artist)));
      const lowPop = s.tier >= 4;
      let bi = 6; // sc = 3
      if (nt === nq) bi = 0;
      else if (nt.indexOf(nq) === 0) bi = lowPop ? 4 : 1;
      else if (nt.indexOf(nq) > 0) bi = lowPop ? 5 : 2;
      else if (na.indexOf(nq) === 0) bi = 3;
      if (na.indexOf(nq) >= 0) hasArtistExact = true;
      if (s.tier <= 2) topExactCount++;
      const ti = s.tier >= 1 && s.tier <= 5 ? (s.tier - 1) : 4;
      const bIdx = bi * 5 + ti;
      (buckets[bIdx] || (buckets[bIdx] = [])).push(s);
      exactCount++;
    }
    const needFuzzy = (exactCount < 12 || (topExactCount < 3 && nq.length >= 4) || (!hasArtistExact && singleTok && nq.length >= 5)) && nq.length >= 3;
    if (!needFuzzy) {
      const res = [];
      for (let bIdx = 0; bIdx < 35 && res.length < 200; bIdx++) {
        const b = buckets[bIdx];
        if (!b) continue;
        if (b.length > 1) b.sort((a, c) => a.title.length - c.title.length);
        for (let j = 0; j < b.length && res.length < 200; j++) res.push(b[j]);
      }
      return res;
    }
    // Fallback toleransi typo (jarak 1-2 huruf / tanpa spasi) saat hasil eksak sedikit/kosong
    // atau tidak ada nama artis yang cocok persis (mis. "the weekend" -> The Weeknd).
    const out = [];
    const exactSlugs = new Set();
    for (let bIdx = 0; bIdx < 35; bIdx++) {
      const b = buckets[bIdx];
      if (!b) continue;
      const sc = SC_BY_BUCKET[(bIdx / 5) | 0];
      for (let j = 0; j < b.length; j++) {
        const s = b[j];
        exactSlugs.add(s.slug);
        out.push({ s, sc });
      }
    }
    const qCompact = nq.replace(/ /g, '');
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (exactSlugs.has(s.slug)) continue;
      const fScore = fuzzyMatchScore(toks, qCompact, s);
      if (fScore >= 0) {
        const sc = (fScore <= 1 && s.tier <= 2) ? 1.5 : (4 + fScore);
        out.push({ s, sc });
      }
    }
    out.sort((a, b) => a.sc - b.sc || a.s.tier - b.s.tier ||
                       a.s.title.length - b.s.title.length);
    return out.slice(0, 200).map((x) => x.s);
  }

  /* ================= iTunes ================= */

  function cleanSearchTitle(t) {
    return String(t || '')
      .replace(/\s*[-–—]\s*(?:\d{4}\s+)?(?:remaster(?:ed)?|radio\s+edit|single\s+version|album\s+version|original\s+mix|mono|stereo|explicit|clean|bonus\s+track|deluxe).*$/i, '')
      .replace(/\s*[\[(](?:feat\.?|ft\.?|with|remaster(?:ed)?|radio\s+edit|\d{4}\s+remaster)[^)\]]*[\])]/ig, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  function primaryArtist(a) {
    return String(a || '').split(/\s*(?:,|&|;|\bfeat\.?\b|\bft\.?\b|\bx\b)\s*/i)[0].trim();
  }

  function scoreResult(r, song, rank) {
    if (!r.previewUrl || !window.RecordingPolicy.isStudio(r)) return -1;
    const rt = norm(r.trackName), ra = norm(r.artistName);
    const wt = norm(song.title),  wa = norm(song.artist);
    const crt = norm(cleanSearchTitle(r.trackName));
    const cwt = norm(cleanSearchTitle(song.title));
    let sc = 0;

    if (rt === wt) sc += 6; else if (rt.indexOf(wt) === 0) sc += 4;
    else if (rt.indexOf(wt) >= 0 || wt.indexOf(rt) >= 0) sc += 2;
    else if (cwt && crt && (crt === cwt || crt.indexOf(cwt) === 0 || cwt.indexOf(crt) === 0)) sc += 3;
    else return -1;

    // Hanya izinkan artis yang cocok / alias resmi; blokir cover band saat trackId tidak dikunci.
    const pa = norm(primaryArtist(song.artist));
    if (ra === wa) sc += 5;
    else if (ra.indexOf(wa) >= 0 || wa.indexOf(ra) >= 0 || sameArtist({ title: r.trackName, artist: r.artistName }, song)) sc += 4;
    else if (pa && pa.length >= 2 && (ra.indexOf(pa) >= 0 || norm(primaryArtist(r.artistName)) === pa)) sc += 3;
    else if (!song.trackId) return -1;
    else sc -= 5;

    // judul polos tanpa embel-embel kurung lebih mungkin jadi rekaman aslinya
    if (!/[([]/.test(r.trackName) && !/[([]/.test(song.title)) sc += 1.5;

    // urutan iTunes sudah terurut relevansi; pakai sebagai pemecah seri
    return sc + (14 - rank) * 0.04;
  }

  function previewOf(r) {
    if (window.RecordingPolicy && typeof window.RecordingPolicy.resolvePreviewUrl === 'function') {
      return window.RecordingPolicy.resolvePreviewUrl(r);
    }
    return (r && (r.previewUrl || r.preview)) || '';
  }

  async function resolve(song) {
    if (song.pre) {
      if (!song.pre.fromSpotify && !window.RecordingPolicy.isStudio(song.pre)) throw new Error('Studio recording unavailable');
      song.pre.preview = previewOf(song.pre);
      return song.pre;
    }
    const ck = 'tl:trk5:' + song.slug;
    const c = LS.get(ck);
    if (c && c.exp > Date.now() && c.preview && window.RecordingPolicy.isStudio(c)) {
      c.preview = previewOf(c);
      if (!song.art && c.art) song.art = c.art;
      return c;
    }

    const searchItunes = async (rawQuery, useTrackId) => {
      // Aksen di kata kunci bikin pencarian iTunes gagal total: "No One Noticed
      // The Marías" nol hasil, "No One Noticed The Marias" ketemu. Tanda baca lain
      // (' # $ &) justru membantu, jadi hanya diakritiknya yang dibuang.
      const term = encodeURIComponent(rawQuery.normalize('NFD').replace(/\p{M}/gu, ''));
      const url = useTrackId
        ? 'https://itunes.apple.com/lookup?id=' + encodeURIComponent(song.trackId) + '&entity=song&country=US'
        : 'https://itunes.apple.com/search?term=' + term + '&entity=song&limit=14&country=US';
      const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
      if (!res.ok) throw new Error('http ' + res.status);
      const data = JSON.parse(await res.text()); // endpoint balas text/javascript
      const results = data.results || [];
      let best = null, bs = 0;
      for (let i = 0; i < results.length; i++) {
        if (useTrackId && String(results[i].trackId) !== String(song.trackId)) continue;
        const sc = scoreResult(results[i], song, i);
        if (sc > bs) { bs = sc; best = results[i]; }
      }
      return best;
    };

    let best = await searchItunes(song.title + ' ' + song.artist, !!song.trackId);
    if (!best && !song.trackId) {
      const cleaned = cleanSearchTitle(song.title) + ' ' + primaryArtist(song.artist);
      if (cleaned.trim().toLowerCase() !== (song.title + ' ' + song.artist).trim().toLowerCase()) {
        best = await searchItunes(cleaned, false);
      }
    }
    if (!best) throw new Error('tidak ketemu');

    const rec = {
      trackId: best.trackId,
      preview: previewOf(best),
      art: song.hdArt || (best.artworkUrl100 || '').replace('100x100', '600x600'),
      title: best.trackName,
      artist: best.artistName,
      album: best.collectionName || '',
      year: (best.releaseDate || '').slice(0, 4),
      link: song.spotifyUrl || best.trackViewUrl || '',
      exp: Date.now() + 7 * 864e5
    };
    if (!song.art && rec.art) song.art = rec.art;
    LS.set(ck, rec);
    return rec;
  }

  /* ================= audio ================= */

  const audio = new Audio();
  audio.preload = 'auto';
  audio.volume = S.muted ? 0 : S.vol;

  let raf = 0, playing = false, playPending = false, playbackEpoch = 0;
  let cancelAudioLoad = null, cancelPendingPlay = null, bufferTimer = 0;
  const AUDIO_TAB_ID = Math.random().toString(36).slice(2);
  let audioChannel = null, mediaSessionResume = null, mediaSessionPause = null, pauseMiniAudio = null;
  let miniSegStopSec = null, miniSegRaf = 0, miniSegOnState = null;

  function pauseAllTabAudio() {
    if (playing || playPending) stopAudio();
    if (typeof stopDuelAudio === 'function') stopDuelAudio();
    if (typeof stopArtistAudio === 'function') stopArtistAudio();
    if (typeof stopSummaryPreview === 'function') stopSummaryPreview();
    if (typeof pauseMiniAudio === 'function') pauseMiniAudio();
  }

  function ensureAudioChannel() {
    if (audioChannel || typeof BroadcastChannel !== 'function') return audioChannel;
    try {
      audioChannel = new BroadcastChannel('tuneup-audio-v1');
      audioChannel.onmessage = (e) => {
        const msg = e && e.data;
        if (msg && msg.type === 'claim' && msg.tab !== AUDIO_TAB_ID) pauseAllTabAudio();
      };
    } catch (e) {}
    return audioChannel;
  }

  function clearMediaSessionState(state = 'paused') {
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaSession) {
        navigator.mediaSession.playbackState = state;
      }
    } catch (e) {}
  }

  function claimAudioFocus(info = {}) {
    const ch = ensureAudioChannel();
    if (ch) {
      try { ch.postMessage({ type: 'claim', tab: AUDIO_TAB_ID }); } catch (e) {}
    }
    mediaSessionResume = typeof info.onPlay === 'function' ? info.onPlay : null;
    mediaSessionPause = typeof info.onPause === 'function' ? info.onPause : null;
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaSession) {
        const ms = navigator.mediaSession;
        if (typeof MediaMetadata === 'function') {
          const art = info.art || '';
          ms.metadata = new MediaMetadata({
            title: info.title || 'TuneUp',
            artist: info.artist || 'Guess the Song',
            album: 'TuneUp',
            artwork: art ? [{ src: art, sizes: '300x300', type: 'image/jpeg' }] : []
          });
        }
        ms.playbackState = 'playing';
        ms.setActionHandler('play', () => { if (mediaSessionResume) mediaSessionResume(); });
        ms.setActionHandler('pause', () => { if (mediaSessionPause) mediaSessionPause(); else pauseAllTabAudio(); });
        ms.setActionHandler('stop', () => { if (mediaSessionPause) mediaSessionPause(); else pauseAllTabAudio(); });
      }
    } catch (e) {}
  }

  function loadAudioMetadata(src) {
    return new Promise((resolve, reject) => {
      let timer;
      const finish = (error) => {
        clearTimeout(timer);
        audio.removeEventListener('loadedmetadata', ready);
        audio.removeEventListener('error', failed);
        if (cancelAudioLoad === cancel) cancelAudioLoad = null;
        error ? reject(error) : resolve();
      };
      const ready = () => finish();
      const failed = () => finish(new Error('Audio unavailable'));
      const cancel = () => finish(new DOMException('Cancelled', 'AbortError'));
      cancelAudioLoad = cancel;
      audio.addEventListener('loadedmetadata', ready);
      audio.addEventListener('error', failed);
      timer = setTimeout(() => finish(new Error('Audio timed out')), 12000);
      audio.src = src;
      audio.load();
    });
  }

  function beginPlayback() {
    return new Promise((resolve, reject) => {
      let timer;
      const finish = (error) => {
        clearTimeout(timer);
        if (cancelPendingPlay === cancel) cancelPendingPlay = null;
        error ? reject(error) : resolve();
      };
      const cancel = () => finish(new DOMException('Cancelled', 'AbortError'));
      cancelPendingPlay = cancel;
      timer = setTimeout(() => finish(new Error('Playback timed out')), 12000);
      try { Promise.resolve(audio.play()).then(() => finish(), finish); }
      catch (error) { finish(error); }
    });
  }

  function audioFailure() {
    stopAudio();
    S.audioFailed = true;
    UI.render();
    UI.status('Could not play the audio. Check your connection and try again.', true);
    $('#retrySong').hidden = false;
    $('#resultRetry').hidden = false;
  }

  function stopAudio() {
    playbackEpoch++;
    playPending = false;
    clearTimeout(bufferTimer);
    if (cancelAudioLoad) cancelAudioLoad();
    if (cancelPendingPlay) cancelPendingPlay();
    cancelAnimationFrame(raf);
    playing = false;
    audio.pause();
    audio.volume = S.muted ? 0 : S.vol;
    UI.head(null);
    if (UI.playSweep) UI.playSweep(null, null);
    UI.playState('idle');
    UI.readout(null);
    clearMediaSessionState('paused');
  }

  async function playClip() {
    if (playing) { stopAudio(); return; }
    if (playPending || S.loading || S.audioFailed || !S.meta || !S.meta.preview) return;
    const attempt = ++playbackEpoch;
    playPending = true;

    // Batas main dibaca ULANG tiap frame (curBatas), bukan dikunci sekali:
    // menekan Skip di tengah putaran menaikkan limit(), dan klipnya ikut
    // memanjang mulus tanpa berhenti.
    const curBatas = () => S.done
      ? Math.min((isFinite(audio.duration) ? audio.duration : 30) - 0.2, 30)
      : limit();

    // Menyambung, bukan mengulang: kalau ada bagian baru yang belum pernah
    // terdengar (baru saja lewat/salah tebak), putar dari situ. Kalau semuanya
    // sudah terdengar, tekan lagi untuk mengulang dari awal.
    let dari = 0;
    if (typeof S.heard !== 'number') S.heard = 0;
    if (S.heard > 0.02 && S.heard < curBatas() - 0.02) dari = S.heard;
    else S.heard = 0;

    UI.playState('loading');
    UI.status('Loading audio…');
    if (typeof unlockSfx === 'function') unlockSfx();
    try {
      // Set currentTime & volume synchronously BEFORE audio.play() so we never
      // lose the browser user-gesture token awaiting an async `seeked` event.
      audio.volume = S.muted ? 0 : S.vol;
      if (Math.abs(audio.currentTime - dari) >= 0.03) {
        try { audio.currentTime = dari; } catch (e) {}
      }
      await beginPlayback();
    } catch (e) {
      if (attempt !== playbackEpoch) return;
      if (e.name === 'NotAllowedError') {
        stopAudio();
        UI.status(typeof I18N !== 'undefined' && I18N ? tr('browserPausedAudio') : 'Your browser paused playback. Tap Play to listen.', true);
      } else audioFailure();
      return;
    }
    if (attempt !== playbackEpoch) return;
    playPending = false;
    playing = true;
    UI.playState('playing');
    UI.status('');
    claimAudioFocus({
      title: S.done && S.song ? S.song.title : 'TuneUp',
      artist: S.done && S.song ? S.song.artist : 'Guess the Song',
      art: S.done ? ((S.meta && S.meta.art) || (S.song && S.song.art) || '') : '',
      onPlay: () => { if (!playing && !playPending) playClip(); },
      onPause: () => { if (playing || playPending) stopAudio(); }
    });

    const tick = () => {
      if (!playing) return;
      if (audio.seeking) { raf = requestAnimationFrame(tick); return; }
      const batas = curBatas();
      const t = Math.max(0, audio.currentTime);
      S.heard = Math.max(S.heard, Math.min(t, batas));
      const prog = clipProgress(t);
      UI.head(prog);
      if (UI.playSweep) UI.playSweep(prog, t);
      UI.readout(t);
      const left = batas - t;
      if (left <= 0) { stopAudio(); return; }
      // S.vol dibaca ulang tiap frame, bukan disimpan di awal: kalau disimpan,
      // geseran volume di tengah lagu akan ditimpa terus oleh nilai lama.
      // Fade pakai max 25% durasi klip supaya klip 0.1s tetap terdengar penuh!
      const v = S.muted ? 0 : S.vol;
      const fade = Math.min(0.08, batas * 0.25);
      audio.volume = v * (left < fade ? Math.max(0, left / fade) : 1);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  /* ================= sesi & pemuatan lagu ================= */

  function saveRun() {
    const stages = S.stages.slice();
    if (S.song) {
      stages[S.stage] = {
        slug: S.song.slug,
        trackId: (S.meta && S.meta.trackId) || S.song.trackId || null,
        title: (S.meta && S.meta.title) || S.song.title,
        artist: (S.meta && S.meta.artist) || S.song.artist,
        guesses: S.guesses, done: S.done, won: S.won
      };
    }
    S.stages = stages;
    if (dailyHubSongCb && dailyHubSongCb.slot && S.daily) {
      const hk = dailyHubSongCb.slot.seed + (dailyHubSongCb.slot.isArchive ? ':arch' : '');
      songHubRuns[hk] = {
        songs: S.daily.songs,
        stages: S.stages.slice(),
        guesses: S.guesses.slice(),
        done: S.done,
        won: S.won
      };
    }
    if (S.daily && !S.daily.isArchive && !dailyHubSongCb) saveDaily();
    // Sengaja TIDAK disimpan ke localStorage: sesi hidup di memori saja, jadi
    // muat ulang halaman selalu memulai yang baru. "Change mode" lalu kembali
    // tetap menyambung karena masih satu muatan halaman.
  }

  function loadRun() {
    const cur = S.stages[S.stage];
    S.guesses = (cur && cur.guesses) || [];
    S.done = !!(cur && cur.done);
    S.won  = !!(cur && cur.won);
  }

  // Tiap kombinasi filter punya sesinya sendiri, di memori saja. Tanpa ini
  // sesi yang berjalan ikut terbawa saat pemain ganti mode, dan tahap yang
  // sudah tercatat tetap memakai lagu lamanya -- filter rock/before-2000 pun
  // bisa memunculkan lagu pop 2010-an yang sudah keluar sebelumnya.
  const RUNS = Object.create(null);
  let runFilter = filterKey();

  function switchRun() {
    if (typeof clearNextPreload === 'function') clearNextPreload();
    RUNS[runFilter] = { stages: S.stages, stage: S.stage, runDone: S.runDone };
    runFilter = filterKey();
    const r = RUNS[runFilter] || { stages: [], stage: 0, runDone: false };
    S.stages = r.stages; S.stage = r.stage; S.runDone = r.runDone;
    S.song = null; S.meta = null;
    loadRun();      // tebakan tahap ini, milik sesi yang baru dipilih
  }

  let classicTopArtists = null;
  let classicStreamMap = null;
  let classicRankCache = null;
  function getClassicStreamMap() {
    if (!classicStreamMap || !classicStreamMap.size) {
      const items = (typeof window !== 'undefined' && window.DUEL_STREAMS_V1 && window.DUEL_STREAMS_V1.items) || [];
      if (items.length) {
        classicStreamMap = new Map();
        for (let i = 0; i < items.length; i++) {
          if (Array.isArray(items[i]) && items[i][0]) {
            classicStreamMap.set(String(items[i][0]), Number(items[i][1]) || 0);
          }
        }
      } else if (!classicStreamMap) {
        return new Map();
      }
    }
    return classicStreamMap;
  }
  function getClassicRankMeta(streamMap) {
    const sig = ALL.length + ':' + (streamMap ? streamMap.size : 0);
    if (classicRankCache && classicRankCache.sig === sig) return classicRankCache;
    const topArtists = new Set();
    const t5RankByArtist = new Map();
    const unstrT5Rank = new Map();
    for (let i = 0; i < ALL.length; i++) {
      const s = ALL[i];
      if (s.tier <= 2 && isClassicEnglishSong(s)) topArtists.add(s.artist);
    }
    for (let i = 0; i < ALL.length; i++) {
      const s = ALL[i];
      if (s.tier !== 5 || !isClassicEnglishSong(s) || CLASSIC_HOLIDAY_RE.test(s.title)) continue;
      const st = (streamMap && s.trackId && streamMap.get(String(s.trackId))) || 0;
      if (st > 0) continue;
      if (/^\s*(?:intro|outro|interlude)\b/i.test(s.title) || /\b(?:interlude|skit)\b/i.test(s.title)) continue;
      const r = t5RankByArtist.get(s.artist) || 0;
      t5RankByArtist.set(s.artist, r + 1);
      unstrT5Rank.set(s, r);
    }
    classicRankCache = { sig, topArtists, unstrT5Rank };
    return classicRankCache;
  }
  const CLASSIC_TIER_BASELINE_STREAMS = { 1: 2000000000, 2: 1000000000, 3: 520000000, 4: 280000000, 5: 60000000 };
  const CLASSIC_STAGE_BANDS = [
    { min: 1500000000, max: Infinity,   exp: 2.5,  unstreamedMaxTier: 1, t5TopRank: 0,        t5TopArtistOnly: false }, // Stage 1 Easy: global English mega-hits (>=1.5B + T1)
    { min: 800000000,  max: 2200000000, exp: 2.0,  unstreamedMaxTier: 2, t5TopRank: 0,        t5TopArtistOnly: false }, // Stage 2 Medium: big familiar hits (800M-2.2B + T1-2)
    { min: 400000000,  max: 1100000000, exp: 1.65, unstreamedMaxTier: 3, t5TopRank: 0,        t5TopArtistOnly: false }, // Stage 3 Hard: recognizable radio hits & classics (400M-1.1B + T2-3)
    { min: 200000000,  max: 550000000,  exp: 1.45, unstreamedMaxTier: 4, t5TopRank: 0,        t5TopArtistOnly: false }, // Stage 4 Expert: deeper hits & famous album cuts (200M-550M + T3-4)
    { min: 0,          max: 350000000,  exp: 1.35, unstreamedMaxTier: 5, t5TopRank: Infinity, t5TopArtistOnly: false }  // Stage 5 Impossible: balanced mix of <=350M hits + full 27.6k T5 vault
  ];
  function getClassicTopArtists() {
    if (!classicTopArtists) {
      classicTopArtists = new Set(ALL.filter((s) => s.tier <= 2).map((s) => s.artist));
    }
    return classicTopArtists;
  }
  const CLASSIC_SKILL_KEY = 'tl:classic:skill';
  function eraKeyForYear(y) {
    const yr = Number(y) || 0;
    if (yr <= 0) return '';
    if (yr < 2000) return 'old';
    if (yr < 2010) return 'y00';
    if (yr < 2020) return 'y10';
    return 'y20';
  }
  function classicStagePerf(won, tries) {
    if (!won) return -0.85;
    const t = Number(tries) || 3;
    if (t <= 1) return 1.0;
    if (t === 2) return 0.72;
    if (t === 3) return 0.32;
    if (t === 4) return -0.05;
    return -0.30;
  }
  function loadClassicSkillMap() {
    const raw = LS.get(CLASSIC_SKILL_KEY, null);
    if (!raw || typeof raw !== 'object') return { g: {}, e: {} };
    return {
      g: raw.g && typeof raw.g === 'object' ? raw.g : {},
      e: raw.e && typeof raw.e === 'object' ? raw.e : {}
    };
  }
  function hasClassicSkillData(map) {
    if (!map) return false;
    for (const k in map.g) if (map.g[k] && map.g[k].n > 0) return true;
    for (const k in map.e) if (map.e[k] && map.e[k].n > 0) return true;
    return false;
  }
  function recordClassicAdaptiveResult(song, won, tries) {
    if (!song) return null;
    const map = loadClassicSkillMap();
    const perf = classicStagePerf(won, tries);
    const bump = (dict, key) => {
      if (!key) return;
      const cur = dict[key] && typeof dict[key] === 'object'
        ? { s: Number(dict[key].s) || 0, n: Number(dict[key].n) || 0 }
        : { s: 0, n: 0 };
      const alpha = cur.n < 3 ? 0.42 : 0.26;
      const nextS = cur.n > 0 ? (cur.s * (1 - alpha) + perf * alpha) : (perf * 0.65);
      dict[key] = {
        s: Math.round(Math.max(-1, Math.min(1, nextS)) * 1000) / 1000,
        n: Math.min(200, cur.n + 1)
      };
    };
    const gKey = song.genre && GENRE_KEYS.includes(song.genre) ? song.genre : '';
    const eKey = eraKeyForYear(song.year);
    if (gKey) bump(map.g, gKey);
    if (eKey) bump(map.e, eKey);
    if (gKey || eKey) LS.set(CLASSIC_SKILL_KEY, map);
    return map;
  }
  function getClassicSongAffinity(song, skillMap) {
    if (!song || !skillMap) return 0;
    const gEntry = song.genre && skillMap.g ? skillMap.g[song.genre] : null;
    const eKey = eraKeyForYear(song.year);
    const eEntry = eKey && skillMap.e ? skillMap.e[eKey] : null;
    const gW = gEntry && gEntry.n > 0 ? Math.min(1, gEntry.n / 4) : 0;
    const eW = eEntry && eEntry.n > 0 ? Math.min(1, eEntry.n / 4) : 0;
    const totW = gW + eW;
    if (!totW) return 0;
    const avg = ((gW ? (Number(gEntry.s) || 0) * gW : 0) + (eW ? (Number(eEntry.s) || 0) * eW : 0)) / totW;
    const overallConf = Math.min(1, totW / 1.5);
    return Math.max(-1, Math.min(1, avg * overallConf));
  }
  function getClassicAdaptiveProfile() {
    // Invisible adaptive skill score in [-1, +1]: negative -> more iconic hits; positive -> deeper challenge
    // Factors: overall stats, streak, current run win rate + guess speed (0.1s..15s), and per-genre/era memory.
    let histSignal = -0.25;
    try {
      const st = typeof allClassicStats === 'function' ? allClassicStats() : null;
      const streak = typeof songStreak === 'function' ? (songStreak('classic').current || 0) : 0;
      if (st && st.runs >= 1) {
        const avg = st.total / st.runs;
        histSignal = Math.max(-1, Math.min(1, (avg - 3.0) / 1.4));
      }
      if (streak >= 5) histSignal = Math.min(1, histSignal + Math.min(0.45, (streak - 4) * 0.09));
    } catch (e) {}
    const done = (S.stages || []).filter((r) => r && r.done);
    let skill = Math.max(-0.85, Math.min(0.85, histSignal));
    if (done.length > 0) {
      const wins = done.filter((r) => r.won).length;
      const runRate = wins / done.length;
      let runSignal = Math.max(-1, Math.min(1, (runRate - 0.6) / 0.4));
      const prev = done[done.length - 1];
      if (prev && !prev.won) runSignal = Math.max(-1, runSignal - 0.25);
      // Guess speed signal: 0.1s/0.5s snipes nudge skill higher; 8s/15s last-try scrapes keep difficulty gentler
      let speedSum = 0;
      let speedCount = 0;
      for (let i = 0; i < done.length; i++) {
        const r = done[i];
        if (!Array.isArray(r.guesses) || !r.guesses.length) continue;
        const base = r.won ? 0.5 : -0.85;
        speedSum += (classicStagePerf(r.won, r.guesses.length) - base) * 0.36;
        speedCount++;
      }
      if (speedCount > 0) {
        const speedAdj = Math.max(-0.28, Math.min(0.25, speedSum / speedCount));
        runSignal = Math.max(-1, Math.min(1, runSignal + speedAdj));
      }
      skill = Math.max(-1, Math.min(1, 0.65 * runSignal + 0.35 * histSignal));
    }
    const skillMap = loadClassicSkillMap();
    const selGenres = parseMulti(S.genre, GENRE_KEYS);
    const selEras = parseMulti(S.era, ERA_KEYS);
    if ((selGenres.length || selEras.length) && hasClassicSkillData(skillMap)) {
      let bSum = 0;
      let bW = 0;
      for (let i = 0; i < selGenres.length; i++) {
        const ent = skillMap.g[selGenres[i]];
        if (ent && ent.n > 0) {
          const w = Math.min(1, ent.n / 4);
          bSum += (Number(ent.s) || 0) * w;
          bW += w;
        }
      }
      for (let i = 0; i < selEras.length; i++) {
        const ent = skillMap.e[selEras[i]];
        if (ent && ent.n > 0) {
          const w = Math.min(1, ent.n / 4);
          bSum += (Number(ent.s) || 0) * w;
          bW += w;
        }
      }
      if (bW > 0) {
        const bucketAvg = bSum / bW;
        const bucketConf = Math.min(1, bW / 1.5);
        const blend = 0.45 * bucketConf;
        skill = Math.max(-1, Math.min(1, skill * (1 - blend) + bucketAvg * blend));
      }
    }
    return {
      skill,
      expDelta: -skill * 0.75,
      floorMult: skill < -0.2 ? (1 + (-skill - 0.2) * 0.3) : 1,
      t5Chance: Math.max(0.15, Math.min(0.55, 0.35 + skill * 0.20)),
      skillMap
    };
  }
  function pickWeightedClassic(list, stageIdx, adapt = null) {
    if (list.length <= 1) return list[0];
    const streamMap = getClassicStreamMap();
    const band = CLASSIC_STAGE_BANDS[Math.max(0, Math.min(stageIdx, CLASSIC_STAGE_BANDS.length - 1))];
    const exp = Math.max(0.75, (band ? band.exp : 1.1) + (adapt ? adapt.expDelta : 0));
    const skillMap = adapt && adapt.skillMap ? adapt.skillMap : null;
    const hasBuckets = hasClassicSkillData(skillMap);
    if (stageIdx >= 4 && streamMap.size) {
      const streamed = [];
      const unstreamed = [];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const real = (s.trackId && streamMap.get(String(s.trackId))) || 0;
        if (real > 0) streamed.push(s);
        else unstreamed.push(s);
      }
      if (streamed.length && unstreamed.length) {
        const t5Chance = adapt ? adapt.t5Chance : 0.35;
        if (Math.random() < t5Chance) {
          const topArtists = getClassicTopArtists();
          let uTotal = 0;
          const uWeights = new Array(unstreamed.length);
          for (let i = 0; i < unstreamed.length; i++) {
            const s = unstreamed[i];
            const isSkit = /^\s*(?:intro|outro|interlude)\b/i.test(s.title);
            const aff = hasBuckets ? getClassicSongAffinity(s, skillMap) : 0;
            const affMult = aff ? Math.exp(aff * 0.45) : 1;
            const w = (topArtists.has(s.artist) ? 2.5 : 1.0) * (isSkit ? 0.35 : 1.0) * affMult;
            uWeights[i] = w;
            uTotal += w;
          }
          let uRoll = Math.random() * uTotal;
          for (let i = 0; i < unstreamed.length; i++) {
            uRoll -= uWeights[i];
            if (uRoll <= 0) return unstreamed[i];
          }
          return unstreamed[unstreamed.length - 1];
        }
        list = streamed;
      }
    }
    let total = 0;
    const weights = new Array(list.length);
    const effs = hasBuckets ? new Array(list.length) : null;
    let meanLog = 0;
    if (hasBuckets) {
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        const real = (s.trackId && streamMap.get(String(s.trackId))) || 0;
        const eff = real > 0 ? real : (CLASSIC_TIER_BASELINE_STREAMS[s.tier] || 100000000);
        const normEff = Math.max(0.5, eff / 100000000);
        effs[i] = normEff;
        meanLog += Math.log(normEff);
      }
      meanLog /= list.length;
    }
    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      let normEff;
      if (hasBuckets) {
        normEff = effs[i];
      } else {
        const real = (s.trackId && streamMap.get(String(s.trackId))) || 0;
        const eff = real > 0 ? real : (CLASSIC_TIER_BASELINE_STREAMS[s.tier] || 100000000);
        normEff = Math.max(0.5, eff / 100000000);
      }
      let w = Math.pow(normEff, exp);
      if (hasBuckets) {
        const aff = getClassicSongAffinity(s, skillMap);
        if (aff) {
          const z = Math.max(-1.8, Math.min(1.8, Math.log(normEff) - meanLog));
          w *= Math.exp(-aff * 0.65 * z);
        }
      }
      weights[i] = w;
      total += w;
    }
    let roll = Math.random() * total;
    for (let i = 0; i < list.length; i++) {
      roll -= weights[i];
      if (roll <= 0) return list[i];
    }
    return list[list.length - 1];
  }
  const SKIP_SPOKEN_PREVIEW_IDS = new Set([
    '1440892167', // Drake — Passionfruit (30s iTunes preview hits the 1-minute spoken Moodymann skit intro)
    '1754219314', // The Lumineers — Ho Hey (2s dead silence at preview start: -60.4 dBFS)
    '1694794945', // Major Lazer — Cold Water (0.5s silent preview start: -57.7 dBFS)
    '1065973980', // Pink Floyd — Wish You Were Here (8s quiet radio static intro: -48.4 dBFS)
    '1433828082', // Metallica — One (8s battlefield sound-effect intro: -58.7 dBFS)
    '1572046440', // Metallica — The Unforgiven (2s silent preview start: -63.3 dBFS)
    '1754024626', // The Lumineers — Sleep On the Floor (quiet ambient preview start: -45.1 dBFS)
    '1582691808'  // JVKE — this is what falling in love feels like (0.5s silent preview start: -44.6 dBFS)
  ]);
  const SAFE_ART_FALLBACK = "data:image/svg+xml;charset=UTF-8," + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><defs><radialGradient id="g" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#173a29"/><stop offset="100%" stop-color="#06130c"/></radialGradient></defs><rect width="200" height="200" fill="url(#g)"/><circle cx="100" cy="100" r="64" fill="none" stroke="rgba(37,224,125,.28)" stroke-width="2"/><circle cx="100" cy="100" r="44" fill="none" stroke="rgba(255,255,255,.1)" stroke-width="1.5"/><circle cx="100" cy="100" r="18" fill="#102b1e" stroke="#25e07d" stroke-width="2.5"/><circle cx="100" cy="100" r="5" fill="#25e07d"/></svg>'
  );
  function setSafeArt(img, url, alt) {
    if (!img) return;
    if (alt !== undefined) img.alt = alt;
    const clean = (url || '').trim();
    img.dataset.artFallback = '';
    img.onerror = () => {
      const cur = img.getAttribute('src') || '';
      if (!img.dataset.artFallback && /600x600/.test(cur)) {
        img.dataset.artFallback = '1';
        img.src = cur.replace('600x600', '300x300');
        return;
      }
      img.onerror = null;
      img.src = SAFE_ART_FALLBACK;
    };
    img.src = clean || SAFE_ART_FALLBACK;
  }
  function pickSongFrom(poolSrc, stageIdx, offset, excludeSlugs = null) {
    // jangan ulang lagu yang sudah keluar di tahap sebelumnya dalam sesi ini
    const used = S.stages.filter(Boolean);
    const usedSlugs = new Set();
    const usedTrackIds = new Set();
    for (let i = 0; i < used.length; i++) {
      if (used[i].slug) usedSlugs.add(used[i].slug);
      if (used[i].trackId) usedTrackIds.add(String(used[i].trackId));
    }
    const fastCheckUsed = poolSrc.length > 200;
    const skipSpoken = !S.custom || S.custom.kind !== 'spotify';
    const avail = poolSrc.filter((s) =>
      (!excludeSlugs || !excludeSlugs.has(s.slug)) &&
      (!skipSpoken || !SKIP_SPOKEN_PREVIEW_IDS.has(String(s.trackId || ''))) &&
      !usedSlugs.has(s.slug) &&
      (!s.trackId || !usedTrackIds.has(String(s.trackId))) &&
      (fastCheckUsed || used.every((u) => !sameRecording(s, u))));
    const from = avail.length ? avail : poolSrc;

    const recent = LS.get('tl:recent', []);
    const recentSet = recent.length ? new Set(recent) : null;
    const fresh = recentSet ? from.filter((s) => !recentSet.has(s.slug)) : from;
    const src = fresh.length > 3 ? fresh : from;
    const pickDiverse = (list, bIdx, adapt) => {
      if (!used.length || list.length <= 4) return pickWeightedClassic(list, bIdx, adapt);
      if (list.length > 200) {
        let best = null;
        for (let tries = 0; tries < 10; tries++) {
          const cand = pickWeightedClassic(list, bIdx, adapt);
          best = cand;
          if (used.every((u) => !sameRecording(cand, u) && !sameArtist(cand, u))) return cand;
        }
        return best;
      }
      const diverse = list.filter((s) => used.every((u) => !sameArtist(s, u)));
      return pickWeightedClassic(diverse.length >= 4 ? diverse : list, bIdx, adapt);
    };
    if (S.custom && S.custom.kind !== 'spotify' && src.length > 1) {
      const ranked = src.slice().sort((a, b) => (a.rank ?? a.tier ?? 0) - (b.rank ?? b.tier ?? 0));
      const core = ranked.length > 48 ? ranked.slice(0, 48) : ranked;
      const pool = (stageIdx < 2 && core.length > 20) ? core.slice(0, Math.max(20, Math.ceil(core.length * 0.6))) : core;
      let total = 0;
      const weights = pool.map((_, i) => (total += (pool.length - i + 4), pool.length - i + 4));
      let roll = Math.random() * total;
      for (let i = 0; i < pool.length; i++) {
        roll -= weights[i];
        if (roll <= 0) return pool[i];
      }
      return pool[pool.length - 1];
    }
    if (!S.custom && !S.daily && !S.challenge && src.length > 1) {
      const streamMap = getClassicStreamMap();
      const bIdx = stageBandIdx(stageIdx);
      const band = CLASSIC_STAGE_BANDS[Math.max(0, Math.min(bIdx, CLASSIC_STAGE_BANDS.length - 1))];
      const adapt = getClassicAdaptiveProfile();
      if (streamMap.size && band) {
        const rankMeta = band.t5TopRank > 0 && band.t5TopRank < Infinity ? getClassicRankMeta(streamMap) : null;
        const matchesBand = (s, strictMax, minFloor) => {
          const st = (s.trackId && streamMap.get(String(s.trackId))) || 0;
          if (st > 0) return st >= minFloor && (!strictMax || st <= band.max);
          if (band.unstreamedMaxTier > 0 && s.tier <= band.unstreamedMaxTier) return true;
          if (band.t5TopRank > 0 && s.tier === 5) {
            if (band.t5TopRank === Infinity) return true;
            const r = rankMeta ? rankMeta.unstrT5Rank.get(s) : undefined;
            if (r !== undefined && r < band.t5TopRank && (!band.t5TopArtistOnly || rankMeta.topArtists.has(s.artist))) return true;
          }
          return false;
        };
        let inBand = src.filter((s) => matchesBand(s, true, band.min));
        if (bIdx < 4 && adapt.floorMult > 1.01 && inBand.length >= 24) {
          const nudged = inBand.filter((s) => matchesBand(s, true, band.min * adapt.floorMult));
          if (nudged.length >= 24) inBand = nudged;
        }
        if (inBand.length < 12 && band.min > 0) inBand = src.filter((s) => matchesBand(s, true, band.min * 0.6));
        if (inBand.length < 12) inBand = src.filter((s) => matchesBand(s, false, band.min * 0.6));
        if (inBand.length >= 12) {
          return pickDiverse(inBand, bIdx, adapt);
        }
      }
      const tiers = [...new Set(src.map((s) => s.tier).filter(Boolean))].sort((a, b) => a - b);
      let pickTier = tiers.length === 1 ? tiers[0] : 0;
      if (tiers.length > 1) {
        // Bobot ramah populer untuk filter sempit / fallback tanpa streamMap
        const upperChance = bIdx >= 4 ? 0.35 : bIdx === 2 ? 0.45 : 0.40;
        pickTier = Math.random() < upperChance ? tiers[tiers.length - 1] : tiers[0];
      }
      if (pickTier) {
        let byTier = src.filter((s) => s.tier === pickTier);
        if (pickTier === 5) {
          const streamedTids = streamMap;
          const streamed = streamedTids.size
            ? byTier.filter((s) => s.trackId && streamedTids.has(String(s.trackId)))
            : [];
          if (streamed.length >= 5) {
            byTier = streamed;
          } else {
            const srcStreamed = streamedTids.size
              ? src.filter((s) => s.trackId && streamedTids.has(String(s.trackId)))
              : [];
            if (srcStreamed.length >= 5) {
              byTier = srcStreamed;
            } else if (byTier.length > 40) {
              const topArtists = getClassicTopArtists();
              const fair = byTier.filter((s) => topArtists.has(s.artist) && !/^\s*(?:intro|outro|interlude)\b/i.test(s.title));
              if (fair.length >= 16) byTier = fair;
            }
          }
        }
        if (byTier.length) return pickDiverse(byTier, bIdx, adapt);
      }
    }
    return src[Math.floor(Math.random() * src.length)];
  }
  function pickSong(offset, excludeSlugs = null) {
    return pickSongFrom(S.pool, S.stage, offset, excludeSlugs);
  }

  async function load(retrySong = null) {
    const me = ++S.epoch;
    lastStreak = null;
    stopAudio();
    if (typeof clearAmbientArt === 'function') clearAmbientArt();
    $('#retrySong').hidden = true;
    $('#resultRetry').hidden = true;
    S.audioFailed = false;
    buildPool();

    if (!S.pool.length) {
      S.song = null; S.meta = null; S.loading = false;
      UI.playState('idle');
      UI.render();
      UI.status('No songs match. Loosen the filters.', true);
      return;
    }

    const cur = S.stages[S.stage];
    let song = retrySong || (cur && cur.slug ? (findSong(cur.slug) || null) : null);

    S.song = null; S.meta = null; S.picked = null; S.loading = true;
    UI.playState('loading');
    UI.status(typeof I18N !== 'undefined' && I18N ? tr('loadingSong') : 'Loading song…');
    UI.render();

    const failedSlugs = new Set();
    const preloaded = (!retrySong && !cur && !S.daily && !S.challenge && typeof takePreloadedStage === 'function')
      ? await takePreloadedStage(S.stage, me)
      : null;
    if (me !== S.epoch) return;
    if (preloaded && preloaded.song && preloaded.meta && preloaded.meta.preview) {
      S.retrySong = preloaded.song;
      if (S.custom && S.custom.kind === 'spotify') fetchSpotifyTrackArt(preloaded.song);
      try {
        S.song = preloaded.song; S.meta = preloaded.meta;
        UI.status('Loading audio…');
        await loadAudioMetadata(preloaded.meta.preview);
        if (me !== S.epoch) return;
        S.loading = false;
        S.startAt = 0;
        S.heard = 0;
        if (S.stage === 0 && !cur) {
          trackActivity('game_start');
          if (S.custom && !S.challenge) trackActivity('custom_start');
        }
        saveRun();
        UI.playState('idle');
        UI.status(S.done ? '' : (typeof I18N !== 'undefined' && I18N ? tr('pressPlayToHear', { len: fmt(limit()) }) : ('Press Play to hear ' + fmt(limit()) + '.')));
        UI.render();
        if (S.done) setTimeout(() => { if (me === S.epoch && S.done) UI.result(); }, 250);
        return;
      } catch (e) {
        if (me !== S.epoch) return;
        if (preloaded.song && preloaded.song.slug) failedSlugs.add(preloaded.song.slug);
        S.song = null; S.meta = null;
      }
    }
    for (let k = 0; k < 5; k++) {
      const cand = S.daily ? S.daily.songs[S.stage]
        : S.challenge ? S.challenge.song
        : S.runChallenge ? S.runChallenge.songs[S.stage]
        : (song || pickSong(k, failedSlugs));
      S.retrySong = cand;
      if (S.custom && S.custom.kind === 'spotify') fetchSpotifyTrackArt(cand);   // lagu aktif duluan
      try {
        const meta = await resolve(cand);
        if (me !== S.epoch) return;             // pemuatan lain sudah menggantikan ini
        S.song = cand; S.meta = meta;
        UI.status('Loading audio…');
        await loadAudioMetadata(meta.preview);
        if (me !== S.epoch) return;
        S.loading = false;

        // Mulai dari detik nol pratinjau: yang diminta adalah intro lagunya,
        // bukan potongan acak dari tengah.
        S.startAt = 0;
        S.heard = 0;          // sudah terdengar sampai detik ke berapa

        if (S.stage === 0 && !cur) {
          trackActivity('game_start');
          if (S.custom && !S.challenge) trackActivity('custom_start');
        }
        saveRun();
        UI.playState('idle');
        UI.status(S.done ? '' : (typeof I18N !== 'undefined' && I18N ? tr('pressPlayToHear', { len: fmt(limit()) }) : ('Press Play to hear ' + fmt(limit()) + '.')));
        UI.render();
        if (S.done) setTimeout(() => { if (me === S.epoch && S.done) UI.result(); }, 250);
        return;
      } catch (e) {
        if (me !== S.epoch) return;
        if (cand && cand.slug) failedSlugs.add(cand.slug);
        if (S.challenge || S.daily || cur || retrySong) break; // Preserve an existing round on retry.
        song = null;                            // kandidat gagal → coba berikutnya
      }
    }

    S.loading = false;
    S.audioFailed = true;
    UI.playState('idle');
    UI.render();
    UI.status('Could not load the song. Check your connection and try again.', true);
    $('#retrySong').hidden = false;
    $('#resultRetry').hidden = false;
  }

  function swapDropdownArt(slugKey, src) {
    if (!slugKey || !src || !UI.dd || typeof UI.dd.querySelectorAll !== 'function') return;
    const nodes = UI.dd.querySelectorAll('.dd-art.ph');
    for (let i = 0; i < nodes.length; i++) {
      if (nodes[i].dataset && nodes[i].dataset.spArt === slugKey && nodes[i].parentNode) {
        const img = document.createElement('img');
        img.className = 'dd-art';
        img.src = src;
        img.alt = '';
        nodes[i].parentNode.replaceChild(img, nodes[i]);
      }
    }
  }

  // Cover asli tiap lagu playlist Spotify (bukan foto playlist), lewat oEmbed
  // resmi Spotify (CORS terbuka). Thumbnail 300px dipakai di dropdown pilihan,
  // versi 640px dipakai di layar reveal.
  function fetchSpotifyTrackArt(song) {
    if (!song || song.artTried || !song.spotifyUrl || !/\/track\/[A-Za-z0-9]{22}/.test(song.spotifyUrl)) {
      return Promise.resolve();
    }
    song.artTried = true;
    return fetch('https://open.spotify.com/oembed?url=' + encodeURIComponent(song.spotifyUrl))
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        const raw = d && typeof d.thumbnail_url === 'string' && /^https:\/\//.test(d.thumbnail_url) ? d.thumbnail_url : '';
        if (!raw) return;
        const hd = raw.replace('ab67616d00001e02', 'ab67616d0000b273');
        song.art = raw;
        if (song.pre) song.pre.art = hd;
        swapDropdownArt(song.slug, raw);
        if (S.song === song && S.meta) {
          S.meta.art = hd;
          if (S.done && $('#resultModal') && !$('#resultModal').hidden) {
            const img = $('#cover');
            if (img) img.src = hd;
            const bg = $('#artBg');
            if (bg) { bg.style.backgroundImage = 'url("' + hd + '")'; bg.classList.add('on'); }
          }
        }
      })
      .catch(() => {});
  }

  let spotifyArtJob = 0;
  function prefetchSpotifyArt(songs) {
    const job = ++spotifyArtJob;
    const queue = songs.filter((s) => !s.artTried && s.spotifyUrl).slice(0, 60);
    let i = 0;
    const worker = async () => {
      while (i < queue.length && job === spotifyArtJob) {
        await fetchSpotifyTrackArt(queue[i++]);
      }
    };
    for (let w = 0; w < 4; w++) worker();
  }

  /* ================= alur permainan ================= */

  function submitGuess(pick) {
    if (S.done || !S.song || S.loading || S.audioFailed) return;
    if (S.guesses.some((g) => sameStageGuess(g, pick))) {
      UI.status(I18N ? tr('alreadyTried') : 'Already tried that song.');
      UI.clearInput();
      return;
    }
    const right = correctAnswer(pick);
    const artistLocked = S.custom && S.custom.kind !== 'spotify' && (!S.runChallenge || S.runChallenge.artistId);
    const near = !right && !artistLocked && sameGuessArtist(pick);
    S.guesses.push({ t: right ? 'right' : (near ? 'near' : 'wrong'), title: pick.title, artist: pick.artist, slug: pick.slug });
    if (right) return finish(true);
    if (S.guesses.length >= TRIES) return finish(false);
    stopAudio();
    playSfx(near ? 'near' : 'wrong');
    saveRun(); UI.render();
    const lastSlot = $('#trySlots') && $('#trySlots').children && $('#trySlots').children[S.guesses.length - 1];
    if (near) {
      triggerUiFx(lastSlot, 'is-fx-near', 480);
    } else {
      triggerUiFx($('#game .search'), 'is-fx-wrong', 360);
    }
    UI.status(near
      ? (I18N ? tr('rightArtistUnlock', { len: fmt(limit()) }) : ('Right artist, wrong song. ' + fmt(limit()) + ' unlocked.'))
      : (I18N ? tr('wrongUnlock', { len: fmt(limit()) }) : ('Not it. ' + fmt(limit()) + ' unlocked now.')));
    UI.clearInput();
    if (UI.q && typeof UI.q.blur === 'function') UI.q.blur();
  }

  function skip() {
    if (S.done || !S.song || S.loading || S.audioFailed) return;
    S.guesses.push({ t: 'skip' });
    if (S.guesses.length >= TRIES) return finish(false);
    saveRun(); UI.render();
    UI.status(I18N ? tr('skippedUnlock', { len: fmt(limit()) }) : ('Skipped. ' + fmt(limit()) + ' unlocked now.'));
    UI.clearInput();
    // Kalau klip masih berputar, curBatas() langsung memanjangkannya mulus;
    // kalau sudah berhenti, otomatis putar sambungan klip baru tanpa klik ulang.
    if (!playing && !playPending && S.meta && S.meta.preview && typeof audio.play === 'function') {
      playClip();
    }
  }

  let nextPreload = null;
  let preloadAudio = null;
  let preloadSeq = 0;

  function clearNextPreload() {
    preloadSeq++;
    nextPreload = null;
    if (preloadAudio) {
      try { preloadAudio.pause(); preloadAudio.removeAttribute('src'); preloadAudio.load(); } catch (e) {}
    }
  }

  function warmPreviewAudio(url) {
    if (!url || typeof Audio !== 'function') return;
    try {
      if (!preloadAudio) {
        preloadAudio = new Audio();
        preloadAudio.preload = 'auto';
        preloadAudio.muted = true;
        preloadAudio.volume = 0;
      }
      preloadAudio.src = url;
      preloadAudio.load();
    } catch (e) {}
  }

  function preloadNextStage() {
    if (S.runDone || S.daily || S.challenge) return;
    const nextIdx = S.stage + 1;
    if (nextIdx >= stageCount() || S.stages[nextIdx]) return;
    const key = filterKey();
    if (nextPreload && nextPreload.key === key && nextPreload.stage === nextIdx) return;

    const mySeq = ++preloadSeq;
    const entry = { key, stage: nextIdx, song: null, meta: null, promise: null };
    nextPreload = entry;

    entry.promise = (async () => {
      try {
        const nextPool = S.runChallenge
          ? [S.runChallenge.songs[nextIdx]].filter(Boolean)
          : computePoolForStage(nextIdx).pool;
        if (!nextPool.length) return null;
        const failed = new Set();
        for (let k = 0; k < 3; k++) {
          if (mySeq !== preloadSeq || filterKey() !== key) return null;
          const cand = S.runChallenge
            ? S.runChallenge.songs[nextIdx]
            : pickSongFrom(nextPool, nextIdx, k, failed);
          if (!cand) return null;
          if (S.custom && S.custom.kind === 'spotify') fetchSpotifyTrackArt(cand);
          try {
            const meta = await resolve(cand);
            if (mySeq !== preloadSeq || filterKey() !== key) return null;
            if (!meta || !meta.preview) {
              if (cand.slug) failed.add(cand.slug);
              if (S.runChallenge) return null;
              continue;
            }
            entry.song = cand;
            entry.meta = meta;
            warmPreviewAudio(meta.preview);
            return { song: cand, meta };
          } catch (e) {
            if (cand && cand.slug) failed.add(cand.slug);
            if (S.runChallenge) return null;
          }
        }
        return null;
      } catch (e) {
        return null;
      }
    })();
  }

  async function takePreloadedStage(stageIdx, expectedEpoch) {
    const entry = nextPreload;
    if (!entry || entry.key !== filterKey() || entry.stage !== stageIdx) return null;
    nextPreload = null;
    if (entry.song && entry.meta) return { song: entry.song, meta: entry.meta };
    if (!entry.promise) return null;
    try {
      const res = await entry.promise;
      if (expectedEpoch !== S.epoch || !res || !res.song || !res.meta) return null;
      return res;
    } catch (e) {
      return null;
    }
  }

  function finish(won) {
    S.done = true; S.won = won;
    stopAudio();
    // Gagal tidak menghentikan sesi -- tahap berikutnya tetap jalan.
    if (S.stage === stageCount() - 1) S.runDone = true;
    saveRun();
    playSfx(won ? ((S.daily || (S.runDone && score() >= stageCount())) ? 'fanfare' : 'win') : 'wrong');
    const isArchDaily = Boolean(S.daily && S.daily.isArchive);
    if (!isArchDaily) lastStreak = updateSongStreak(won);
    if (!S.daily && !S.custom && !S.challenge && !S.runChallenge && S.song) {
      recordClassicAdaptiveResult(S.song, won, S.guesses.length);
    }
    if (S.daily && !isArchDaily) {
      trackActivity('daily_complete', { won, attempts: S.guesses.length });
      if (!dailyHubSongCb) submitDailyCommunity('song', S.daily.day, won, won ? S.guesses.length : 0);
    }
    if (S.runDone) {
      if (S.daily) { if (!isArchDaily && !dailyHubSongCb) completeDaily(); }
      else recordStats();
    }
    if (!isArchDaily) checkRunBadges(won);
    UI.render(); UI.streak(); UI.clearInput();
    if (UI.q && typeof UI.q.blur === 'function') UI.q.blur();
    UI.status('');
    S.heard = 0;      // saat terungkap, putar lagunya dari awal
    // Diputar SEKARANG, bukan setelah modal muncul: makin dekat ke klik aslinya,
    // makin aman dari kebijakan autoplay browser -- sekaligus terasa lebih responsif.
    // Kalah pun tetap diputar: justru saat itulah kamu ingin dengar lagunya.
    UI.autoplay();
    preloadNextStage();
    const finishedEpoch = S.epoch;
    setTimeout(() => { if (S.epoch === finishedEpoch && S.done) UI.result(); }, 420);
  }

  function nextStage() {
    closeAll();
    if (S.challenge) { UI.lobby(); return; }
    if (S.stage >= stageCount() - 1) { UI.runResult(); return; }
    S.stage++;
    const cur = S.stages[S.stage];
    S.guesses = (cur && cur.guesses) || [];
    S.done = !!(cur && cur.done);
    S.won  = !!(cur && cur.won);
    S.song = null; S.meta = null;
    saveRun();
    UI.game();
    return load();
  }

  function newRun() {
    clearNextPreload();
    closeAll();
    if (S.daily || S.runChallenge) { UI.lobby(); return; }
    if (S.custom && S.custom.fullRounds) S.custom.rounds = S.custom.fullRounds;
    S.stages.filter(Boolean).forEach((x) => pushRecent(x.slug));
    S.stages = []; S.stage = 0; S.runDone = false;
    S.guesses = []; S.done = false; S.won = false;
    S.song = null; S.meta = null;
    UI.game();
    load();
  }

  /* ============ mode kustom: main lagu-lagu satu artis ============ */

  // Ambil lagu satu artis dari iTunes (tanpa kunci). Hasilnya sudah membawa
  // preview + sampul lewat .pre, jadi resolve() melewatinya tanpa request lagi.
  async function fetchArtistSongs(artistId) {
    if (String(artistId).startsWith('local:')) {
      return localArtistSongs(String(artistId).slice(6));
    }
    const url = 'https://itunes.apple.com/lookup?id=' + encodeURIComponent(artistId) +
                '&entity=song&limit=200&country=US';
    const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!res.ok) throw new Error('http ' + res.status);
    const data = JSON.parse(await res.text());
    const results = data.results || [];
    const artistRow = results.find((r) => r.wrapperType === 'artist');
    const primaryKey = artistRow && artistRow.artistName ? norm(artistRow.artistName) : '';
    const aliases = primaryKey
      ? Object.entries(ARTIST_ALIASES).filter(([, ms]) => ms.some((m) => norm(m) === primaryKey)).map(([k]) => k)
      : [];
    const leadKeys = primaryKey ? [primaryKey, ...aliases] : [];
    const editionKey = (t) => recordingTitle((t || '')
      .replace(/[([]\s*[^)\]]*(?:\b(?:bonus track|single version|radio edit|album version|extended(?: version)?|deluxe version|remastered version|amended|explicit|clean|spanish(?:\s+version)?|spanglish(?:\s+version)?|english(?:\s+version)?|alternate(?:\s+\w+)?|video mix|radio mix|club mix)\b|\bvs\.?\s+[^)\]]*)[)\]]/gi, ' ')
      .replace(/\s*[-–—]\s*(?:bonus track|single version|radio edit|album version|extended(?: version)?|deluxe version|stripped|radio mix|spanish(?:\s+version)?|spanglish(?:\s+version)?)\s*$/i, ' ')
      .replace(/&/g, ' and '));
    const dupTagScore = (t) => /[([]\s*(?:[^)\]]*(?:\b(?:feat\.?|ft\.?|featuring|bonus track|single version|radio edit|album version|extended|deluxe|amended|explicit|clean|remaster|mix|spanish|spanglish|english|alternate)\b|\bvs\.?\s+[^)\]]*))[)\]]|[-–—]\s*(?:bonus track|single version|radio edit|album version|extended|deluxe|\d{4}\s+remaster|remaster|stripped|radio mix|spanish|spanglish)\s*$|\b(?:feat\.?|ft\.?|featuring)\b|(?:&|\S)[.…]{2,}/i.test(t) ? 1 : 0;
    const censoredPrefix = (t) => {
      const hasEditTag = /[([]\s*(?:radio edit|clean(?:\s+version)?|edited)\s*[)\]]/i.test(t || '');
      const stripped = (t || '').replace(/\s*[([]\s*(?:feat\.?|ft\.?|featuring|with|radio edit|clean(?:\s+version)?|edited)\s*[^)\]]*[)\]]/gi, '').trim();
      const m = (hasEditTag || /[&*$][.…]{2,}$/.test(stripped)) && stripped.match(/^(.+?)\s*[&*$]*[.…]{2,}\s*$/);
      const toks = m ? recordingTitle(m[1]).split(' ').filter(Boolean) : [];
      return toks.length >= 2 ? toks : [];
    };
    const startsWithToks = (fullTitle, prefixToks) => {
      if (!prefixToks.length) return false;
      const fullToks = recordingTitle(fullTitle).split(' ').filter(Boolean);
      return fullToks.length > prefixToks.length && prefixToks.every((tk, idx) => fullToks[idx] === tk);
    };
    const songs = [];
    let leadCount = 0;
    for (let rawIdx = 0; rawIdx < results.length; rawIdx++) {
      const r = results[rawIdx];
      if (r.wrapperType !== 'track' || r.kind !== 'song' || !r.previewUrl ||
          !window.RecordingPolicy.isStudio(r)) continue;
      if (r.trackTimeMillis > 0 && r.trackTimeMillis < 75000 &&
          /\b(?:intro|outro|interlude)\b/i.test(r.trackName)) continue;
      const ra = norm(r.artistName || '');
      const isLead = !leadKeys.length || leadKeys.some((k) => ra.indexOf(k) >= 0);
      if (isLead) leadCount++;
      else if (rawIdx >= 100 && leadCount >= 12) continue;

      const title = r.trackName, artist = r.artistName, sl = slug([title, artist]);
      const art = (r.artworkUrl100 || '').replace('100x100', '600x600');
      const year = (r.releaseDate || '').slice(0, 4);
      const song = {
        title, artist, tier: 0, region: '', genre: '', year, art,
        slug: sl, hay: norm(title + ' ' + artist),
        pre: { trackId: r.trackId, preview: previewOf(r), art, title, artist, album: r.collectionName || '',
               year, link: r.trackViewUrl || '', exp: Date.now() + 7 * 864e5 }
      };
      const ek = editionKey(title);
      const artists = songArtists(song);
      const cToks = censoredPrefix(title);
      const prevIdx = songs.findIndex((prev) => {
        if (prev.slug === sl || sameRecording(prev, song)) return true;
        const shared = [...songArtists(prev)].some((a) => artists.has(a));
        if (!shared) return false;
        if (ek && ek === editionKey(prev.title)) return true;
        if (cToks.length && !censoredPrefix(prev.title).length && startsWithToks(prev.title, cToks)) return true;
        const pToks = censoredPrefix(prev.title);
        return pToks.length && !cToks.length && startsWithToks(title, pToks);
      });
      if (prevIdx >= 0) {
        const prev = songs[prevIdx];
        const prevCens = censoredPrefix(prev.title).length > 0;
        const newCens = cToks.length > 0;
        if (prevCens && !newCens) { songs[prevIdx] = song; continue; }
        if (!prevCens && newCens) continue;
        const sNew = dupTagScore(title), sOld = dupTagScore(prev.title);
        if (sNew < sOld || (sNew === sOld && title.length < prev.title.length)) songs[prevIdx] = song;
        continue;
      }
      songs.push(song);
    }
    songs.forEach((s, idx) => {
      s.rank = idx;
      s.tier = idx < 10 ? 1 : idx < 25 ? 2 : idx < 45 ? 3 : 4;
    });
    return songs;
  }

  const customArtistPhotos = new Map();
  const customArtistPhotosTried = new Set();
  function getArtistPhotoUrl(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    if (typeof window !== 'undefined' && window.ArtistDetective && typeof window.ArtistDetective.getArtistPhoto === 'function') {
      const sp = window.ArtistDetective.getArtistPhoto(raw);
      if (sp) return sp;
    }
    return customArtistPhotos.get(norm(raw)) || '';
  }
  function artistInitials(name) {
    const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return '?';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[1][0]).toUpperCase();
  }
  function swapArtistAvatars(host, key, url) {
    if (!host || !key || !url || typeof host.querySelectorAll !== 'function') return;
    host.querySelectorAll('[data-ap]').forEach((el) => {
      if (el.dataset && el.dataset.ap === key && el.parentNode) {
        const img = document.createElement('img');
        img.className = el.classList && el.classList.contains('artist-chip-avatar') ? 'artist-chip-avatar' : 'artist-avatar';
        img.src = url;
        img.alt = '';
        if (el.dataset.apName) img.dataset.apName = el.dataset.apName;
        el.parentNode.replaceChild(img, el);
      }
    });
  }
  function setArtistPill(targetEl, text, artistName, avatarCls) {
    if (!targetEl) return;
    targetEl.textContent = text;
    if (targetEl.dataset) {
      delete targetEl.dataset.apPending;
      delete targetEl.dataset.apCls;
      delete targetEl.dataset.apArtist;
    }
    const cleanArtist = String(artistName || '').trim();
    if (!cleanArtist || typeof targetEl.prepend !== 'function') return;
    const pic = getArtistPhotoUrl(cleanArtist);
    if (pic) {
      targetEl.textContent = '';
      const img = document.createElement('img');
      img.className = avatarCls;
      img.src = pic;
      img.alt = '';
      img.dataset.apName = cleanArtist;
      const span = document.createElement('span');
      span.className = 'pill-txt';
      span.textContent = text;
      targetEl.appendChild(img);
      targetEl.appendChild(span);
      return;
    }
    if (targetEl.dataset) {
      targetEl.dataset.apPending = norm(cleanArtist);
      targetEl.dataset.apCls = avatarCls;
      targetEl.dataset.apArtist = cleanArtist;
    }
    hydrateCustomArtistPhotos([cleanArtist]);
  }
  function syncPendingArtistPill(targetEl, key, url) {
    if (!targetEl || !targetEl.dataset || targetEl.dataset.apPending !== key || !url) return;
    const txt = targetEl.textContent;
    const artist = targetEl.dataset.apArtist || '';
    const cls = targetEl.dataset.apCls || 'gamemode-avatar';
    setArtistPill(targetEl, txt, artist, cls);
  }
  if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('error', (e) => {
      const img = e && e.target;
      if (!img || img.tagName !== 'IMG' || !img.classList || !img.parentNode) return;
      const isPill = img.classList.contains('gamemode-avatar') || img.classList.contains('run-mode-avatar');
      const isAv = img.classList.contains('artist-avatar') || img.classList.contains('artist-chip-avatar')
        || img.classList.contains('ag-dd-art') || img.classList.contains('ag-guess-avatar');
      if (!isPill && !isAv) return;
      if (isPill) { img.parentNode.removeChild(img); return; }
      const ph = document.createElement('span');
      const baseCls = img.classList.contains('artist-chip-avatar') ? 'artist-chip-avatar'
        : img.classList.contains('artist-avatar') ? 'artist-avatar'
        : img.classList.contains('ag-dd-art') ? 'ag-dd-art'
        : 'ag-guess-avatar';
      ph.className = baseCls + ' ph';
      ph.setAttribute('aria-hidden', 'true');
      const fallbackName = (img.dataset && img.dataset.apName)
        || (img.closest && img.closest('[data-name]') && img.closest('[data-name]').dataset.name)
        || '';
      ph.textContent = artistInitials(fallbackName);
      img.parentNode.replaceChild(ph, img);
    }, true);
  }
  function hydrateCustomArtistPhotos(names) {
    if (typeof fetch !== 'function' || !Array.isArray(names) || !names.length) return;
    if (typeof window === 'undefined' || !window.ArtistDetective || typeof window.ArtistDetective.getArtistPhoto !== 'function') return;
    const missing = [];
    const seen = new Set();
    for (let i = 0; i < names.length; i++) {
      const nm = String(names[i] || '').trim();
      const k = norm(nm);
      if (!k || seen.has(k) || customArtistPhotosTried.has(k) || getArtistPhotoUrl(nm)) continue;
      seen.add(k);
      customArtistPhotosTried.add(k);
      missing.push(nm);
      if (missing.length >= 6) break;
    }
    if (!missing.length) return;
    fetch('/api/artist-photo?names=' + encodeURIComponent(missing.join('|')))
      .then((r) => (r && r.ok ? r.json() : null))
      .then((d) => {
        const map = d && d.photos && typeof d.photos === 'object' ? d.photos : null;
        if (!map) return;
        for (const [rawKey, url] of Object.entries(map)) {
          if (!url || !/^https:\/\//.test(url)) continue;
          const k = norm(rawKey);
          if (!k) continue;
          customArtistPhotos.set(k, url);
          swapArtistAvatars($('#artistResults'), k, url);
          swapArtistAvatars($('#customQuick'), k, url);
          syncPendingArtistPill($('#gameMode'), k, url);
          syncPendingArtistPill($('#runModeTag'), k, url);
        }
      })
      .catch(() => {});
  }

  // Daftar artis untuk dropdown pencarian; cocok persis/awalan + artis roster utama didahulukan.
  async function searchArtists(q) {
    const url = 'https://itunes.apple.com/search?term=' + encodeURIComponent(q) +
                '&entity=musicArtist&limit=10&country=US';
    const res = await fetch(url);
    if (!res.ok) return [];
    const data = JSON.parse(await res.text());
    const nq = norm(q), seen = Object.create(null), list = [];
    for (const r of (data.results || [])) {
      if (!r.artistId || !r.artistName || seen[r.artistId]) continue;
      seen[r.artistId] = 1;
      const na = norm(r.artistName);
      let sc = 3;
      if (na === nq) sc = 0; else if (na.indexOf(nq) === 0) sc = 1; else if (na.indexOf(nq) >= 0) sc = 2;
      const known = (typeof window !== 'undefined' && window.ArtistDetective && typeof window.ArtistDetective.getArtistPhoto === 'function' && window.ArtistDetective.getArtistPhoto(r.artistName)) ? 1 : 0;
      list.push({ id: r.artistId, name: r.artistName, genre: r.primaryGenreName || '', sc, known });
    }
    const rank = (x) => (x.sc === 0 && x.known) ? 0
      : (x.sc === 1 && x.known) ? 1
      : (x.sc === 0 ? 2 : (x.sc === 1 ? 3 : (x.sc === 2 && x.known ? 4 : (x.known ? 5 : x.sc + 4))));
    list.sort((a, b) => rank(a) - rank(b) || a.name.length - b.name.length);
    return list.slice(0, 6);
  }

  const POPULAR_ARTISTS = [
    { id: '159260351', name: 'Taylor Swift' },
    { id: '479756766', name: 'The Weeknd' },
    { id: '271256', name: 'Drake' },
    { id: '278873078', name: 'Bruno Mars' },
    { id: '471744', name: 'Coldplay' },
    { id: '1065981054', name: 'Billie Eilish' },
    { id: '62820413', name: 'Arctic Monkeys' },
    { id: '63346553', name: 'Rihanna' },
    { id: '412778295', name: 'Ariana Grande' },
    { id: '1031397873', name: 'Dua Lipa' },
    { id: '320569549', name: 'Justin Bieber' },
    { id: '183313439', name: 'Ed Sheeran' },
    { id: '277293880', name: 'Lady Gaga' },
    { id: '111051', name: 'Eminem' },
    { id: '368183298', name: 'Kendrick Lamar' },
    { id: '605800394', name: 'SZA' },
    { id: '979458609', name: 'Olivia Rodrigo' },
    { id: '471260289', name: 'Harry Styles' },
    { id: '390647681', name: 'Sabrina Carpenter' },
    { id: '966309175', name: 'Post Malone' },
    { id: '464296584', name: 'Lana Del Rey' },
    { id: '1419227', name: 'Beyoncé' },
    { id: '262836961', name: 'Adele' },
    { id: '64387566', name: 'Katy Perry' },
    { id: '1798556', name: 'Maroon 5' },
    { id: '358714030', name: 'Imagine Dragons' },
    { id: '148662', name: 'Linkin Park' },
    { id: '3296287', name: 'Queen' },
    { id: '32940', name: 'Michael Jackson' },
    { id: '549236696', name: 'Travis Scott' },
    { id: '830588310', name: 'Doja Cat' },
    { id: '890403665', name: 'Shawn Mendes' },
    { id: '217005', name: 'Britney Spears' },
    { id: '137057909', name: 'Miley Cyrus' },
    { id: '280215834', name: 'Selena Gomez' },
    { id: '336249253', name: 'Charlie Puth' },
    { id: '156488786', name: 'Sam Smith' },
    { id: '324916925', name: 'Halsey' },
    { id: '1446365464', name: 'Tate McRae' },
    { id: '1264818718', name: 'Chappell Roan' },
    { id: '935727853', name: 'Camila Cabello' },
    { id: '280215821', name: 'Demi Lovato' },
    { id: '260414340', name: 'OneRepublic' },
    { id: '28721078', name: 'Sia' },
    { id: '338264227', name: 'Ellie Goulding' },
    { id: '334854763', name: 'Kesha' },
    { id: '4488522', name: 'P!nk' },
    { id: '259398', name: 'Christina Aguilera' },
    { id: '91853', name: 'Mariah Carey' },
    { id: '13952', name: 'Whitney Houston' },
    { id: '63729', name: 'Céline Dion' },
    { id: '20044', name: 'Madonna' },
    { id: '54657', name: 'Elton John' },
    { id: '46726', name: 'Stevie Wonder' },
    { id: '217039', name: 'Backstreet Boys' },
    { id: '396754057', name: 'One Direction' },
    { id: '114342891', name: 'Jonas Brothers' },
    { id: '398120', name: '*NSYNC' },
    { id: '577354628', name: 'Fifth Harmony' },
    { id: '477515548', name: 'Little Mix' },
    { id: '973181994', name: 'ZAYN' },
    { id: '471260298', name: 'Niall Horan' },
    { id: '316265', name: 'Kelly Clarkson' },
    { id: '348580754', name: 'Meghan Trainor' },
    { id: '466059563', name: 'Bebe Rexha' },
    { id: '570372593', name: 'Zara Larsson' },
    { id: '1265164818', name: 'Ava Max' },
    { id: '894337', name: 'George Michael' },
    { id: '548421', name: 'Wham!' },
    { id: '2715720', name: 'Kanye West' },
    { id: '128050210', name: 'Future' },
    { id: '5869117', name: 'Lil Wayne' },
    { id: '105998', name: '2Pac' },
    { id: '112058', name: '50 Cent' },
    { id: '95705522', name: 'Chris Brown' },
    { id: '15885', name: 'Usher' },
    { id: '316069', name: 'Alicia Keys' },
    { id: '78257321', name: 'Ne-Yo' },
    { id: '82842423', name: 'Khalid' },
    { id: '442122051', name: 'Frank Ocean' },
    { id: '1019899019', name: 'Daniel Caesar' },
    { id: '420368335', name: 'Tyler, The Creator' },
    { id: '278464538', name: 'Nicki Minaj' },
    { id: '956078923', name: 'Cardi B' },
    { id: '73705833', name: 'J. Cole' },
    { id: '3261325', name: 'Akon' },
    { id: '255303209', name: 'Flo Rida' },
    { id: '360391', name: 'Black Eyed Peas' },
    { id: '1435848034', name: 'The Kid LAROI' },
    { id: '256673237', name: 'T-Pain' },
    { id: '136975', name: 'The Beatles' },
    { id: '112018', name: 'Nirvana' },
    { id: '657515', name: 'Radiohead' },
    { id: '954266', name: 'Green Day' },
    { id: '889780', name: 'Red Hot Chili Peppers' },
    { id: '487143', name: 'Pink Floyd' },
    { id: '5040714', name: 'AC/DC' },
    { id: '3996865', name: 'Metallica' },
    { id: '6906197', name: 'Foo Fighters' },
    { id: '512633', name: 'Oasis' },
    { id: '158038', name: 'Fleetwood Mac' },
    { id: '219350813', name: 'The Neighbourhood' },
    { id: '290242959', name: 'Tame Impala' },
    { id: '1069739468', name: 'Cigarettes After Sex' },
    { id: '28673423', name: 'Fall Out Boy' },
    { id: '75950796', name: 'Paramore' },
    { id: '14748659', name: 'My Chemical Romance' },
    { id: '567072', name: 'Gorillaz' },
    { id: '542640016', name: 'The 1975' },
    { id: '497546276', name: 'Mitski' },
    { id: '122782', name: 'Bon Jovi' },
    { id: '106621', name: 'Guns N\' Roses' },
    { id: '78500', name: 'U2' },
    { id: '6483093', name: 'The Killers' },
    { id: '5468295', name: 'Daft Punk' },
    { id: '5557599', name: 'David Guetta' },
    { id: '298496035', name: 'Avicii' },
    { id: '1062085272', name: 'Alan Walker' },
    { id: '980795202', name: 'Marshmello' },
    { id: '580391756', name: 'The Chainsmokers' },
    { id: '635806094', name: 'Kygo' },
    { id: '368433979', name: 'Zedd' },
    { id: '1126808565', name: 'Bad Bunny' },
    { id: '889327', name: 'Shakira' },
    { id: '290814601', name: 'Karol G' },
    { id: '25514958', name: 'Daddy Yankee' },
    { id: '444520760', name: 'J Balvin' },
    { id: '1107186883', name: 'Rauw Alejandro' },
    { id: '90895', name: 'Enrique Iglesias' },
    { id: '1258279972', name: 'Joji' },
    { id: '290699', name: 'Earth, Wind & Fire' },
    { id: '807028', name: 'Westlife' },
    { id: '16586443', name: 'John Legend' },
    { id: '1260160', name: 'Nelly Furtado' },
    { id: '155138', name: 'Sean Paul' },
    { id: '259118085', name: 'Jason Derulo' },
    { id: '161541223', name: 'Gotye' },
    { id: '1104179033', name: 'Dominic Fike' },
    { id: '4416594', name: 'John Lennon' },
    { id: '2307230', name: 'Yellowcard' },
    { id: '85932', name: 'Bryan Adams' },
    { id: '148377', name: 'Depeche Mode' },
    { id: '27044968', name: 'Pitbull' },
    { id: '201955086', name: 'Calvin Harris' },
    { id: '398128', name: 'Justin Timberlake' },
    { id: '1352449404', name: 'JAY-Z' },
    { id: '1237012992', name: 'Don Toliver' },
    { id: '349736311', name: 'Twenty One Pilots' }
  ];
  const CUSTOM_RECENT_KEY = 'tl:custom:recent';
  function shuffledPopular(exclude) {
    const list = POPULAR_ARTISTS.slice();
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = list[i]; list[i] = list[j]; list[j] = tmp;
    }
    if (exclude && exclude.size && list.length > exclude.size * 2) {
      const head = [], tail = [];
      for (const a of list) (exclude.has(norm(a.name)) ? tail : head).push(a);
      return head.concat(tail);
    }
    return list;
  }
  let popularPool = shuffledPopular();
  let popularOffset = 0;
  const recentArtists = () => LS.get(CUSTOM_RECENT_KEY, []).filter((a) => a && a.id && a.name);
  function pushRecentArtist(id, name) {
    const next = [{ id: String(id), name }, ...recentArtists().filter((a) => String(a.id) !== String(id) && norm(a.name) !== norm(name))];
    LS.set(CUSTOM_RECENT_KEY, next.slice(0, 6));
  }
  function clearRecentArtists() {
    LS.set(CUSTOM_RECENT_KEY, []);
    renderQuickArtists(true);
  }
  function popularState() {
    const recent = recentArtists();
    const seen = new Set(recent.map((a) => norm(a.name)));
    const avail = popularPool.filter((a) => !seen.has(norm(a.name)));
    const size = recent.length ? 4 : 8;
    const start = avail.length ? (popularOffset % avail.length) : 0;
    const popular = avail.slice(start).concat(avail.slice(0, start)).slice(0, size);
    return { recent, avail, size, popular };
  }
  function refreshPopularArtists() {
    const { avail, size, popular } = popularState();
    popularOffset += size;
    if (popularOffset >= avail.length) {
      popularPool = shuffledPopular(new Set(popular.map((a) => norm(a.name))));
      popularOffset = 0;
    }
    renderQuickArtists(true);
  }
  function surprisePopularArtist() {
    const last = recentArtists()[0];
    const pool = POPULAR_ARTISTS.filter((a) => !last || (String(a.id) !== String(last.id) && norm(a.name) !== norm(last.name)));
    const source = pool.length ? pool : POPULAR_ARTISTS;
    if (!source.length) return;
    const pick = source[Math.floor(Math.random() * source.length)];
    startCustom(pick.id, pick.name);
  }
  function localArtistSongs(artistName) {
    const key = norm(artistName);
    return ALL.filter((s) => norm(s.artist) === key)
      .slice()
      .sort((a, b) => a.tier - b.tier)
      .map((s, idx) => ({ ...s, slug: s.slug, hay: s.hay, rank: idx }));
  }
  function localArtistMatches(q) {
    const nq = norm(q);
    if (!nq) return [];
    const counts = new Map();
    for (const s of ALL) counts.set(s.artist, (counts.get(s.artist) || 0) + 1);
    const toks = nq.split(' ');
    const qCompact = nq.replace(/ /g, '');
    const list = [];
    const exactNames = new Set();
    for (const [name, count] of counts) {
      if (count < STAGES) continue;
      const na = norm(name);
      if (na.indexOf(nq) < 0) continue;
      const sc = na === nq ? 0 : na.indexOf(nq) === 0 ? 1 : 2;
      exactNames.add(name);
      list.push({ id: 'local:' + name, name, genre: count + ' tracks', sc });
    }
    if (list.length < 4 && nq.length >= 3) {
      for (const [name, count] of counts) {
        if (count < STAGES || exactNames.has(name)) continue;
        const na = norm(name);
        const fScore = fuzzyMatchScore(toks, qCompact, { hay: na });
        if (fScore >= 0) list.push({ id: 'local:' + name, name, genre: count + ' tracks', sc: 3 + fScore });
      }
    }
    list.sort((a, b) => a.sc - b.sc || a.name.length - b.name.length);
    return list.slice(0, 6);
  }

  let customStartReq = 0;
  function setCustomBusy(busy) {
    if (typeof document.querySelectorAll === 'function') {
      document.querySelectorAll('#artistResults button, #customQuick button').forEach((b) => { b.disabled = busy; });
    }
  }

  // Mulai satu sesi kustom dari artis terpilih.
  async function startCustom(artistId, artistName, fromDeepLink = false, quizSlug = '') {
    const req = ++customStartReq;
    const hint = $('#customHint');
    if (fromDeepLink && $('#customModal')) {
      closeAll();
      $('#customModal').hidden = false;
    }
    setCustomBusy(true);
    hint.className = 'custom-hint'; hint.textContent = I18N ? tr('customLoadingArtist', { name: artistName }) : ('Loading ' + artistName + '…');
    let songs;
    try {
      songs = await fetchArtistSongs(artistId);
    } catch (e) {
      if (!catalogHydrated) await ensureSongsLoaded();
      songs = localArtistSongs(artistName);
      if (songs.length < STAGES) {
        if (req !== customStartReq) return;
        setCustomBusy(false);
        hint.className = 'custom-hint warn'; hint.textContent = I18N ? tr('customLoadArtistErr') : 'Could not load that artist. Try another.'; return;
      }
    }
    if (req !== customStartReq || (!fromDeepLink && $('#customModal') && $('#customModal').hidden)) {
      setCustomBusy(false);
      return;
    }
    setCustomBusy(false);
    if (songs.length < STAGES) {
      hint.className = 'custom-hint warn';
      hint.textContent = I18N ? tr('customTooFewTracks', { n: songs.length, min: STAGES }) : ('Only ' + songs.length + ' original tracks found — need at least ' + STAGES + '. Try another artist.');
      return;
    }
    pushRecentArtist(artistId, artistName);
    delete RUNS['custom:' + artistId];              // dari modal selalu mulai sesi baru
    S.challenge = null; S.runChallenge = null; S.daily = null;
    S.custom = { id: String(artistId), label: artistName, songs, quizSlug: quizSlug || '' };
    switchRun();                                    // parkir sesi katalog, pindah ke slot kustom
    S.stages = []; S.stage = 0; S.runDone = false;
    S.guesses = []; S.done = false; S.won = false;
    S.song = null; S.meta = null;
    closeAll();
    UI.game();
    load();
  }

  const CUSTOM_HINT = 'Pick an artist — we pick 5 of their songs.';
  function renderQuickArtists(visible = true) {
    const host = $('#customQuick');
    if (!host) return;
    if (!visible) { host.hidden = true; return; }
    const { recent, avail, size, popular } = popularState();
    const chipHtml = (a) => {
      const pic = getArtistPhotoUrl(a.name);
      const av = pic
        ? '<img class="artist-chip-avatar" src="' + esc(pic) + '" alt="" data-ap-name="' + esc(a.name) + '" loading="lazy" decoding="async">'
        : '<span class="artist-chip-avatar ph" data-ap="' + esc(norm(a.name)) + '" data-ap-name="' + esc(a.name) + '" aria-hidden="true">' + esc(artistInitials(a.name)) + '</span>';
      return '<button type="button" class="artist-chip" data-id="' + esc(String(a.id)) +
        '" data-name="' + esc(a.name) + '">' + av + '<span>' + esc(a.name) + '</span></button>';
    };
    const chipGroup = (lbl, items, actionHtml) => items.length
      ? '<div class="custom-quick-group"><div class="custom-quick-head"><span class="custom-quick-lbl">' + esc(lbl) + '</span>' +
        (actionHtml || '') +
        '</div><div class="custom-chips">' +
        items.map(chipHtml).join('') + '</div></div>'
      : '';
    const clearLbl = I18N ? tr('clearBtn') : 'Clear';
    const refreshLbl = I18N ? tr('refreshBtn') : '↻ Refresh';
    const surpriseLbl = I18N ? tr('surpriseMe') : '✦ Surprise me';
    const recentLbl = I18N ? tr('recentArtists') : 'Recent artists';
    const popularLbl = I18N ? tr('popularArtists') : 'Popular artists';
    const clearBtn = '<button type="button" class="custom-quick-clear" id="clearRecentArtists">' + esc(clearLbl) + '</button>';
    const refreshBtn = avail.length > size
      ? '<button type="button" class="custom-quick-clear" id="refreshPopularArtists">' + esc(refreshLbl) + '</button>'
      : '';
    const surpriseBtn = '<button type="button" class="custom-quick-clear" id="surprisePopularArtist">' + esc(surpriseLbl) + '</button>';
    const popularActions = '<div class="custom-quick-actions">' + surpriseBtn + refreshBtn + '</div>';
    host.innerHTML = chipGroup(recentLbl, recent, clearBtn) + chipGroup(popularLbl, popular, popularActions);
    host.hidden = !host.innerHTML;
    hydrateCustomArtistPhotos([...recent, ...popular].map((a) => a.name));
  }
  function openCustom() {
    ensureSongsLoaded();
    closeAll();
    customStartReq++;
    setCustomBusy(false);
    $('#artistQ').value = '';
    if ($('#artistClear')) $('#artistClear').hidden = true;
    const box = $('#artistResults'); box.scrollTop = 0; box.hidden = true; box.innerHTML = '';
    renderQuickArtists(true);
    const h = $('#customHint'); h.className = 'custom-hint'; h.textContent = I18N ? tr('customHint') : CUSTOM_HINT;
    open($('#customModal'));
    setTimeout(() => $('#artistQ').focus(), 40);
  }
  function renderArtists(list) {
    const box = $('#artistResults');
    if (!list.length) { box.scrollTop = 0; box.hidden = true; box.innerHTML = ''; renderQuickArtists(true); return; }
    box.innerHTML = list.map((a) => {
      const pic = getArtistPhotoUrl(a.name);
      const av = pic
        ? '<img class="artist-avatar" src="' + esc(pic) + '" alt="" data-ap-name="' + esc(a.name) + '" loading="lazy" decoding="async">'
        : '<span class="artist-avatar ph" data-ap="' + esc(norm(a.name)) + '" data-ap-name="' + esc(a.name) + '" aria-hidden="true">' + esc(artistInitials(a.name)) + '</span>';
      return '<li><button type="button" class="artist-row" data-id="' + esc(String(a.id)) +
        '" data-name="' + esc(a.name) + '">' + av + '<span class="artist-name">' + esc(a.name) + '</span>' +
        (a.genre ? '<span class="artist-genre">' + esc(a.genre) + '</span>' : '') +
        '</button></li>';
    }).join('');
    box.hidden = false;
    box.scrollTop = 0;
    renderQuickArtists(false);
    hydrateCustomArtistPhotos(list.map((a) => a.name));
  }

  /* ================= daily challenge ================= */

  const DUEL_BEST_KEYS = { streams: 'tl:duel:streams:best', year: 'tl:duel:best' };
  function duelStats() {
    const saved = LS.get('tl:duel:stats', {});
    const streamsBest = Math.max(0, Number(LS.get(DUEL_BEST_KEYS.streams, 0)) || 0, Number(saved.streamsBest) || 0);
    const yearBest = Math.max(0, Number(LS.get(DUEL_BEST_KEYS.year, 0)) || 0, Number(saved.yearBest) || 0);
    const runs = Math.max(0, Number(saved.runs) || 0);
    return { streamsBest, yearBest, best: Math.max(streamsBest, yearBest), runs };
  }
  const artistDailyKey = (day) => 'tl:artist:daily:v1:' + day;
  function artistDailyStreak() {
    const DG = window.DailyGame;
    const today = DG ? DG.day() : '';
    const completed = LS.get('tl:artist:daily:completed', []);
    return DG ? DG.streak(completed, today) : { current: 0, best: 0 };
  }
  function artistStats() {
    const saved = LS.get('tl:artist:stats', {});
    const won = Math.max(0, Number(saved.won) || 0);
    const played = Math.max(won, Number(saved.played) || 0);
    const best = Math.max(0, Number(saved.best) || 0);
    const current = Math.max(0, Number(saved.current) || 0);
    const rawDist = Array.isArray(saved.dist) && saved.dist.length === 11
      ? saved.dist.map((n) => Math.max(0, Number(n) || 0))
      : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    const ds = artistDailyStreak();
    return { played, won, best, current, dist: rawDist, dailyStreak: ds.current, dailyBest: ds.best };
  }

  const dailyKey = (day) => 'tl:daily:v2:' + day;
  function dailyStats() {
    const daily = window.DailyGame, today = daily.day();
    const completed = LS.get('tl:daily:completed', []);
    const wins = [];
    const dist = [0, 0, 0, 0, 0, 0];
    let lostToday = false, played = 0;
    for (const date of new Set(Array.isArray(completed) ? completed : [])) {
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) continue;
      const saved = LS.get(dailyKey(date)) || LS.get('tl:daily:v1:' + date);
      if (!saved) continue;
      const slugs = daily.plan(window.DAILY_POOL_V1, date).map(slug);
      const result = daily.restore(saved, slugs);
      if (!result || !result.runDone) continue;
      played++;
      const stage = result.stages[0];
      if (stage.won) {
        wins.push(date);
        const at = stage.guesses.findIndex((g) => g.t === 'right');
        if (at >= 0 && at < TRIES) dist[at]++;
      } else {
        dist[TRIES]++;
        if (date === today) lostToday = true;
      }
    }
    const streak = daily.streak(wins, today);
    if (lostToday) streak.current = 0;
    return { ...streak, played, won: wins.length, dist };
  }
  function dailyHubStats() {
    const today = window.DailyGame && window.DailyGame.day ? window.DailyGame.day() : new Date().toISOString().slice(0, 10);
    const Hub = window.TuneUpDailyHub;
    const completedRaw = LS.get('tl:dailyhub:completed', []);
    const daySet = new Set(Array.isArray(completedRaw) ? completedRaw.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && d <= today) : []);
    const byDay = new Map();
    try {
      const len = typeof localStorage !== 'undefined' && Number.isFinite(localStorage.length) ? localStorage.length : 0;
      for (let i = 0; i < len; i++) {
        const k = localStorage.key(i);
        if (!k || !k.startsWith('tl:dailyhub:v1:')) continue;
        const day = k.slice('tl:dailyhub:v1:'.length);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > today) continue;
        const st = LS.get(k, null);
        if (!st || !st.done) continue;
        daySet.add(day);
        const sc = Math.max(0, Math.min(300, Number(st.totalScore) || 0));
        byDay.set(day, sc);
      }
    } catch (e) {}
    const days = [...daySet].sort();
    const played = days.length;
    const bands = [0, 0, 0, 0, 0]; // 0-99, 100-179, 180-239, 240-279, 280-300
    let sumScore = 0, scoredCount = 0, bestScore = 0;
    for (const day of days) {
      if (!byDay.has(day)) continue;
      const sc = byDay.get(day);
      sumScore += sc;
      scoredCount++;
      if (sc > bestScore) bestScore = sc;
      const bi = sc >= 280 ? 4 : sc >= 240 ? 3 : sc >= 180 ? 2 : sc >= 100 ? 1 : 0;
      bands[bi]++;
    }
    const avg = scoredCount ? Math.round(sumScore / scoredCount) : 0;
    let current = 0, best = 0;
    if (Hub && typeof Hub.streakOverview === 'function') {
      const ov = Hub.streakOverview(days, today);
      current = Number(ov.current) || 0;
      best = Number(ov.best) || 0;
    } else if (window.DailyGame && typeof window.DailyGame.streak === 'function') {
      const st = window.DailyGame.streak(days, today);
      current = Number(st.current) || 0;
      best = Number(st.best) || 0;
    }
    const recent = [...byDay.entries()]
      .sort((a, b) => (a[0] < b[0] ? 1 : -1))
      .slice(0, 5)
      .map(([day, score]) => ({ day, score }));
    return { played, avg, bestScore, current, best, bands, recent };
  }
  const dailyStreak = dailyStats;
  function refreshDailyArtist() {
    const btn = $('#openDailyArtist');
    const status = $('#dailyArtistStatus');
    const badge = $('#dailyArtistDoneBadge');
    const card = $('#dailyArtistCard');
    if (!btn || !status) return;
    const DG = window.DailyGame;
    const day = DG && DG.day ? DG.day() : '';
    const saved = day ? LS.get(artistDailyKey(day), null) : null;
    const current = artistStats().dailyStreak || 0;
    const triesN = saved && Array.isArray(saved.guessIds) ? saved.guessIds.length : 0;
    const details = [];
    if (current > 0) details.push(I18N ? tr('dailyArtistStreakLbl', { n: current }) : (current + '-day streak'));
    if (saved && saved.done) {
      const rem = DG && DG.remaining ? DG.remaining() : '';
      if (rem) details.push(I18N ? tr('dailyArtistNextShort', { t: rem }) : ('Next artist in ' + rem));
    } else if (triesN > 0) {
      details.push(I18N ? tr('dailyArtistTriesSoFar', { n: triesN }) : (triesN + '/10 tries used'));
    }
    status.textContent = details.join(' · ');
    status.hidden = !details.length;
    if (badge) {
      if (saved && saved.done) {
        badge.textContent = saved.won ? ('✓ ' + triesN + '/10') : (I18N ? tr('dailyBadgeDone') : 'Done');
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }
    if (card) {
      if (saved && saved.done) card.dataset.done = saved.won ? 'win' : 'lose';
      else if (card.removeAttribute) card.removeAttribute('data-done');
    }
    btn.textContent = saved && saved.done
      ? (I18N ? tr('viewResult') : 'View daily result')
      : (triesN > 0 ? (I18N ? tr('continueDaily') : 'Continue daily') : (I18N ? tr('playDaily') : 'Play daily'));
  }
  function refreshDaily() {
    const day = window.DailyGame.day(), saved = LS.get(dailyKey(day)) || LS.get('tl:daily:v1:' + day);
    const current = dailyStreak().current;
    const status = $('#dailyStatus');
    const badge = $('#dailyDoneBadge');
    const card = $('#dailySongCard');
    const details = [];
    if (current) details.push(I18N ? tr('dailyWinStreakLbl', { n: current }) : (current + '-win streak'));
    if (saved && saved.runDone) {
      const rem = window.DailyGame.remaining();
      details.push(I18N ? tr('dailyNextSongShort', { t: rem }) : ('Next song in ' + rem));
    }
    if (status) {
      status.textContent = details.join(' · ');
      status.hidden = !details.length;
    }
    const st0 = saved && saved.runDone && Array.isArray(saved.stages) ? saved.stages[0] : null;
    const won = !!(st0 && st0.won);
    const triesN = st0 && Array.isArray(st0.guesses) ? st0.guesses.length : 0;
    if (badge) {
      if (saved && saved.runDone) {
        badge.textContent = won && triesN ? ('✓ ' + triesN + '/' + TRIES) : (I18N ? tr('dailyBadgeDone') : 'Done');
        badge.hidden = false;
      } else {
        badge.hidden = true;
      }
    }
    if (card) {
      if (saved && saved.runDone) card.dataset.done = won ? 'win' : 'lose';
      else if (card.removeAttribute) card.removeAttribute('data-done');
    }
    if ($('#openDaily')) {
      $('#openDaily').textContent = saved && saved.runDone
        ? (I18N ? tr('viewResult') : 'View daily result')
        : saved ? (I18N ? tr('continueDaily') : 'Continue daily') : (I18N ? tr('playDaily') : 'Play daily');
    }
    refreshDailyArtist();
    if (typeof window !== 'undefined' && window.TuneUpDailyUI && typeof window.TuneUpDailyUI.refreshLobbyDailyUI === 'function') {
      window.TuneUpDailyUI.refreshLobbyDailyUI();
    }
  }
  function saveDaily() {
    if (!S.daily || S.daily.isArchive) return;
    const key = dailyKey(S.daily.day), saved = LS.get(key);
    // An already completed result is immutable, including across browser tabs.
    if (saved && saved.runDone) return;
    LS.set(key, { stage: S.stage, stages: S.stages, runDone: S.runDone });
  }
  const dailyCommunityCache = new Map();
  const dailyCommunityInFlight = new Set();
  function canUseCommunityApi() {
    return typeof fetch === 'function' && typeof location === 'object' && /^https?:$/.test(location.protocol || '');
  }
  function formatDailyCommunity(data, kind = 'song', userWon = true, userTries = 1) {
    if (!data || !data.ok || !(Number(data.plays) >= 1)) return null;
    const plays = Math.max(1, Number(data.plays) || 0);
    const wins = Math.max(0, Number(data.wins) || 0);
    const pct = Number.isFinite(Number(data.winRate)) ? Number(data.winRate) : Math.round((wins / plays) * 100);
    const isEs = !!(I18N && settings.lang === 'es');
    const avgNum = Number(data.avgTries) || 0;
    const avgStr = isEs
      ? String(avgNum.toFixed(1)).replace('.', ',')
      : avgNum.toFixed(1);
    const bArr = Array.isArray(data.buckets) ? data.buckets.map((n) => Math.max(0, Number(n) || 0)) : [0, 0, 0, 0, 0];
    const triesN = userWon ? Math.max(1, Number(userTries) || 1) : 0;
    const uIdx = userWon
      ? (kind === 'artist' ? Math.min(4, Math.max(0, Math.ceil(triesN / 2) - 1)) : Math.min(4, Math.max(0, triesN - 1)))
      : -1;
    const losses = Math.max(0, plays - wins);
    let slowerWins = 0;
    if (userWon && uIdx >= 0) {
      for (let i = uIdx + 1; i < 5; i++) slowerWins += (bArr[i] || 0);
    }
    const beatCount = userWon ? (slowerWins + losses) : 0;
    let beatPct = userWon ? Math.min(99, Math.round((beatCount / plays) * 100)) : 0;
    if (beatPct === 0 && userWon && avgNum > triesN + 0.05) {
      beatPct = Math.min(95, Math.max(12, Math.round(((avgNum - triesN) / avgNum) * 100)));
    }
    const sameCount = (userWon && uIdx >= 0) ? Math.max(1, bArr[uIdx] || 1) : 0;
    const samePct = userWon ? Math.min(100, Math.max(1, Math.round((sameCount / plays) * 100))) : 0;

    const clipEn = ['0.1s', '0.5s', '2s', '8s', '15s'][uIdx] || '0.1s';
    const clipId = ['0,1d', '0,5d', '2d', '8d', '15d'][uIdx] || '0,1d';
    const ordEn = ['1st try', '2nd try', '3rd try', '4th try', '5th try'][uIdx] || (triesN + ' tries');
    const artistBucketEn = ['1–2 tries', '3–4 tries', '5–6 tries', '7–8 tries', '9–10 tries'][uIdx] || (triesN + ' tries');
    const artistBucketId = ['1–2 tebakan', '3–4 tebakan', '5–6 tebakan', '7–8 tebakan', '9–10 tebakan'][uIdx] || (triesN + ' tebakan');
    const tryLabel = kind === 'artist'
      ? (isId ? artistBucketId : artistBucketEn)
      : (isId ? ('tebakan ke-' + triesN + ' (' + clipId + ')') : (ordEn + ' (' + clipEn + ')'));
    const youLabel = isId
      ? (triesN + 'x')
      : (triesN === 1 ? '1 try' : (triesN + ' tries'));

    let head = '';
    let badge = '';
    let sub = '';

    if (userWon) {
      const clipSuffix = kind === 'artist' ? '' : (' (' + (isId ? clipId : clipEn) + ')');
      if (beatPct > 0) {
        head = I18N ? tr('dcFasterThan', { pct: beatPct }) : ('Faster than ' + beatPct + '% of players');
      } else if (triesN === 1) {
        head = I18N ? tr('dcFastestFirst', { clip: clipSuffix }) : ('#1 fastest today · 1st try' + clipSuffix);
      } else {
        head = I18N ? tr('dcMatchedPace', { n: triesN }) : ("Matched today's pace · " + triesN + ' tries');
      }
      badge = I18N
        ? tr('dcBadgeWin', { you: youLabel, avg: avgStr })
        : ('You: ' + youLabel + ' · ' + avgStr + ' avg');
      sub = kind === 'artist'
        ? (I18N ? tr('dcSubArtistWin', { pct, samePct, tryLabel }) : (pct + '% of players solved · ' + samePct + '% in ' + tryLabel))
        : (I18N ? tr('dcSubSongWin', { pct, samePct, tryLabel }) : (pct + '% of players solved · ' + samePct + '% on ' + tryLabel));
    } else {
      const missPct = Math.max(1, 100 - pct);
      head = I18N ? tr('dcToughMissed', { pct: missPct }) : (missPct + '% of players also missed');
      if (wins > 0) {
        badge = I18N ? tr('dcBadgeLose', { avg: avgStr }) : ('You: X · ' + avgStr + ' avg');
        sub = kind === 'artist'
          ? (I18N ? tr('dcSubArtistAvg', { pct, avg: avgStr }) : (pct + '% of players solved · avg ' + avgStr + ' tries'))
          : (I18N ? tr('dcSubSongAvg', { pct, avg: avgStr }) : (pct + '% of players solved · avg ' + avgStr + ' tries'));
      } else {
        badge = I18N ? tr('dcBadgeZero') : '0% solved';
        sub = kind === 'artist'
          ? (I18N ? tr('dcSubArtistZero') : '0% of players solved today so far')
          : (I18N ? tr('dcSubSongZero') : '0% of players solved today so far');
      }
    }
    return { head, badge, sub };
  }
  function paintDailyCommunity(el, data, kind = 'song', userWon = true, userTries = 1) {
    if (!el) return;
    const model = formatDailyCommunity(data, kind, userWon, userTries);
    if (!model) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.innerHTML =
      '<span class="dc-row">' +
        '<span class="dc-head"><span class="dc-dot" aria-hidden="true"></span><span>' + esc(model.head) + '</span></span>' +
        '<span class="dc-badge">' + esc(model.badge) + '</span>' +
      '</span>' +
      '<span class="dc-sub">' + esc(model.sub) + '</span>';
    el.hidden = false;
  }
  function submitDailyCommunity(kind, day, won, tries) {
    if (!canUseCommunityApi() || !day) return;
    const sentKey = 'tl:dailyStatSent:' + kind + ':' + day;
    const cacheKey = kind + ':' + day;
    if (LS.get(sentKey) || dailyCommunityInFlight.has(cacheKey)) return;
    dailyCommunityInFlight.add(cacheKey);
    const normTries = won ? Math.max(1, Number(tries) || 1) : 0;
    const targetEl = () => (kind === 'artist' ? $('#agDailyCommunity') : $('#dailyCommunity'));
    fetch('/api/daily-stats', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, day, won: !!won, tries: normTries })
    }).then((r) => (r && r.ok ? r.json() : null)).then((data) => {
      if (!data || !data.ok) return;
      LS.set(sentKey, 1);
      dailyCommunityCache.set(cacheKey, { data, kind, userWon: !!won, userTries: normTries });
      paintDailyCommunity(targetEl(), data, kind, !!won, normTries);
    }).catch(() => {}).finally(() => {
      dailyCommunityInFlight.delete(cacheKey);
    });
  }
  function ensureDailyCommunity(kind, day, el, won, tries) {
    if (!el) return;
    const normTries = won ? Math.max(1, Number(tries) || 1) : 0;
    const cacheKey = kind + ':' + day;
    const cached = dailyCommunityCache.get(cacheKey);
    if (cached && cached.data && Number(cached.data.plays) >= 1) {
      paintDailyCommunity(el, cached.data, kind, !!won, normTries);
    } else {
      el.hidden = true;
      el.innerHTML = '';
    }
    if (!canUseCommunityApi() || !day) return;
    const sentKey = 'tl:dailyStatSent:' + kind + ':' + day;
    if (!LS.get(sentKey)) {
      submitDailyCommunity(kind, day, won, normTries);
      return;
    }
    if (dailyCommunityInFlight.has(cacheKey)) return;
    fetch('/api/daily-stats?kind=' + encodeURIComponent(kind) + '&day=' + encodeURIComponent(day), { cache: 'no-store' })
      .then((r) => (r && r.ok ? r.json() : null))
      .then((data) => {
        if (!data || !data.ok || !(Number(data.plays) >= 1)) return;
        const cur = dailyCommunityCache.get(cacheKey);
        if (cur && cur.data && Number(cur.data.plays) > Number(data.plays)) return;
        dailyCommunityCache.set(cacheKey, { data, kind, userWon: !!won, userTries: normTries });
        paintDailyCommunity(el, data, kind, !!won, normTries);
      }).catch(() => {});
  }
  function syncDailyCommunityLang() {
    if (S.daily && S.daily.day && $('#dailyCommunity') && !$('#dailyCommunity').hidden) {
      const c = dailyCommunityCache.get('song:' + S.daily.day);
      if (c) paintDailyCommunity($('#dailyCommunity'), c.data, 'song', c.userWon, c.userTries);
    }
    if ($('#agDailyCommunity') && !$('#agDailyCommunity').hidden) {
      const day = window.DailyGame && typeof window.DailyGame.day === 'function' ? window.DailyGame.day() : '';
      const c = day && dailyCommunityCache.get('artist:' + day);
      if (c) paintDailyCommunity($('#agDailyCommunity'), c.data, 'artist', c.userWon, c.userTries);
    }
  }

  function completeDaily() {
    if (!S.daily || S.daily.isArchive) return;
    const completed = LS.get('tl:daily:completed', []);
    if (!completed.includes(S.daily.day)) LS.set('tl:daily:completed', [...completed, S.daily.day].sort());
  }
  async function startDaily() {
    ensureSongsLoaded();
    closeAll();
    const day = window.DailyGame.day();
    const songs = window.DailyGame.plan(window.DAILY_POOL_V1, day).map((s) => ({
      title: s[0], artist: s[1], tier: s[2], region: s[3], genre: s[4], year: s[5], art: s[6],
      trackId: s[7] || null,
      slug: slug(s), hay: norm(s[0] + ' ' + s[1])
    }));
    S.daily = { day, songs };
    S.custom = null; S.challenge = null; S.runChallenge = null;
    switchRun();
    const saved = window.DailyGame.restore(LS.get(dailyKey(day)) || LS.get('tl:daily:v1:' + day), songs.map((s) => s.slug));
    Object.assign(S, saved || { stage: 0, stages: [], runDone: false });
    S.song = null; S.meta = null;
    loadRun();
    UI.clearInput(); UI.game();
    if (S.runDone) { saveDaily(); completeDaily(); UI.render(); UI.status('Daily complete. Come back tomorrow for a new song.'); UI.runResult(); return; }
    await load();
  }

  /* ================= friend challenge ================= */

  function trackToSong(r) {
    const title = r.trackName, artist = r.artistName;
    const art = (r.artworkUrl100 || '').replace('100x100', '600x600');
    const year = (r.releaseDate || '').slice(0, 4);
    return {
      title, artist, tier: 0, region: '', genre: '', year, art, trackId: r.trackId,
      slug: slug([title, artist]), hay: norm(title + ' ' + artist),
      pre: { trackId: r.trackId, preview: previewOf(r), art, title, artist,
        album: r.collectionName || '', year, link: r.trackViewUrl || '' }
    };
  }

  function parseDailyChallengeHash(hash) {
    const m = /^#daily=(\d{4}-\d{2}-\d{2})\.([0-5])$/.exec(String(hash || ''));
    if (!m) return null;
    return { day: m[1], tries: Number(m[2]) };
  }
  function parsePlaylistChallengeSearch(search) {
    try {
      const p = new URLSearchParams(search || '');
      const sp = (p.get('spotify') || p.get('playlist') || '').trim();
      const raw = (p.get('chal') || '').trim();
      const m = /^(\d{1,3})\.(\d{1,3})$/.exec(raw);
      if (!sp || !m) return null;
      const sc = Number(m[1]), total = Number(m[2]);
      if (total < 1 || sc > total) return null;
      const songs = parseInt(p.get('songs') || '', 10);
      return { sp, score: sc, total, songs: Number.isFinite(songs) && songs >= 1 ? songs : undefined };
    } catch (e) {
      return null;
    }
  }

  async function acceptChallenge() {
    const dailyIncoming = parseDailyChallengeHash(location.hash);
    if (dailyIncoming) {
      startDaily();
      return;
    }
    const plIncoming = parsePlaylistChallengeSearch(location.search);
    if (plIncoming && !location.hash) {
      $('#challengeIntro').hidden = true;
      if (plIncoming.songs) setSpotifyRoundsChoice(plIncoming.songs);
      setClassicTab('spotify');
      startSpotifyPlaylist(plIncoming.sp, plIncoming.songs);
      return;
    }
    if (location.hash.startsWith('#duel=')) {
      const duelIncoming = window.ReleaseDuel ? window.ReleaseDuel.parseChallenge(location.hash) : null;
      if (!duelIncoming || !launchDuelChallenge) return;
      if (!launchDuelChallenge(duelIncoming)) {
        $('#challengeMessage').textContent = I18N ? tr('chDuelLoadErr') : 'Could not load the tracks from this duel link. Ask your friend for a new link.';
      }
      return;
    }
    if (location.hash.startsWith('#artist=')) {
      const artistIncoming = window.ArtistDetective ? window.ArtistDetective.parseChallenge(location.hash) : null;
      if (!artistIncoming || !launchArtistChallenge) return;
      if (!launchArtistChallenge(artistIncoming)) {
        $('#challengeMessage').textContent = I18N ? tr('chArtistLoadErr') : 'Could not load the artist from this challenge link. Ask your friend for a new link.';
      }
      return;
    }
    const single = window.TrackChallenge.parse(location.hash);
    const run = single ? null : window.TrackChallenge.parseRun(location.hash);
    if (!single && !run) return;
    const ticket = ++S.epoch;
    const button = $('#acceptChallenge'), message = $('#challengeMessage');
    button.disabled = true;
    message.textContent = I18N ? tr('chLoading') : 'Loading your challenge…';
    try {
      const [tracks] = await Promise.all([
        single
          ? window.TrackChallenge.lookup(single.id).then((t) => [t])
          : window.TrackChallenge.lookupRun(run.ids),
        ensureSongsLoaded()
      ]);
      const artistId = single ? tracks[0].artistId : run.artistId;
      // Include the artist catalogue for custom challenges, alongside normal suggestions.
      let extras = [];
      if (artistId) {
        try { extras = await fetchArtistSongs(artistId); } catch (e) { /* Main catalogue remains available. */ }
      }
      if (ticket !== S.epoch) return;
      const challengeSongs = tracks.map(trackToSong);
      const songs = new Map([...ALL, ...extras, ...challengeSongs].map((s) => [s.slug, s]));
      S.daily = null;
      if (single) {
        S.runChallenge = null;
        S.challenge = { ...single, song: challengeSongs[0] };
        S.custom = { id: 'challenge:' + single.id, label: 'Friend challenge', songs: [...songs.values()] };
        delete RUNS['challenge:' + single.id];
      } else {
        const artistLabel = run.artistId
          ? ((extras[0] && extras[0].artist) || (challengeSongs[0] && challengeSongs[0].artist) || null)
          : null;
        S.challenge = null;
        S.runChallenge = { ...run, artistLabel, songs: challengeSongs };
        S.custom = { id: 'run:' + run.ids.join('-'), label: artistLabel || 'Friend challenge', songs: [...songs.values()] };
        delete RUNS['run:' + run.ids.join('-')];
      }
      switchRun();
      UI.clearInput();
      UI.game();
      await load();
    } catch (e) {
      if (ticket !== S.epoch) return;
      message.textContent = run
        ? (I18N ? tr('chRunLoadErr') : 'Could not load all songs in this challenge. Check your connection or try again. A preview may no longer be available.')
        : (I18N ? tr('chSongLoadErr') : 'Could not load this exact song. Check your connection or try again. The preview may no longer be available.');
      button.textContent = I18N ? tr('tryAgain') : 'Try again';
    } finally {
      if (ticket === S.epoch || S.challenge || S.runChallenge) button.disabled = false;
    }
  }

  function showIncomingChallenge() {
    const hash = location.hash || '';
    const isSingle = hash.startsWith('#challenge=');
    const isRun = hash.startsWith('#run=');
    const isDuel = hash.startsWith('#duel=');
    const isArtist = hash.startsWith('#artist=');
    const dailyIncoming = parseDailyChallengeHash(hash);
    const plIncoming = !hash ? parsePlaylistChallengeSearch(location.search || '') : null;
    if (!isSingle && !isRun && !isDuel && !isArtist && !dailyIncoming && !plIncoming) return false;
    const kicker = $('#challengeKicker');
    const title = $('#challengeTitle');
    if (dailyIncoming) {
      const today = window.DailyGame && window.DailyGame.day ? window.DailyGame.day() : '';
      const sameDay = !today || dailyIncoming.day === today;
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = false;
      $('#acceptChallenge').hidden = false;
      $('#acceptChallenge').disabled = false;
      $('#acceptChallenge').textContent = I18N ? tr('acceptChallenge') : 'Accept challenge';
      if (kicker) {
        kicker.textContent = I18N ? tr('dailySongHeading') : 'Daily Song';
        if (kicker.dataset) delete kicker.dataset.mode;
      }
      if (title) title.textContent = I18N ? tr('dailyChalTitle') : 'Daily Song challenge';
      $('#challengeRules').innerHTML = I18N
        ? tr('dailyChalRules')
        : 'One song. Five tries. Same clip lengths:<br>0.1s → 0.5s → 2s → 8s → 15s.';
      const clipLen = dailyIncoming.tries > 0 ? fmt(LADDER[Math.min(LADDER.length - 1, dailyIncoming.tries - 1)]) : '';
      if (sameDay) {
        $('#challengeMessage').textContent = dailyIncoming.tries > 0
          ? (I18N ? tr('dailyChalFriendWon', { len: clipLen, n: dailyIncoming.tries })
            : ('Your friend solved today\'s Daily Song in ' + clipLen + ' (' + dailyIncoming.tries + '/5 tries). Can you beat them?'))
          : (I18N ? tr('dailyChalFriendMissed')
            : 'Your friend couldn\'t solve today\'s Daily Song. Can you beat it?');
      } else {
        $('#challengeMessage').textContent = dailyIncoming.tries > 0
          ? (I18N ? tr('dailyChalOldWon', { day: dailyIncoming.day, len: clipLen })
            : ('Your friend solved the ' + dailyIncoming.day + ' Daily Song in ' + clipLen + '. Try today\'s Daily Song!'))
          : (I18N ? tr('dailyChalOldMissed', { day: dailyIncoming.day })
            : ('Your friend played the ' + dailyIncoming.day + ' Daily Song. Try today\'s Daily Song!'));
      }
      return true;
    }
    if (plIncoming) {
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = false;
      $('#acceptChallenge').hidden = false;
      $('#acceptChallenge').disabled = false;
      $('#acceptChallenge').textContent = I18N ? tr('acceptChallenge') : 'Accept challenge';
      if (kicker) {
        kicker.textContent = I18N ? tr('plChalKicker') : 'Playlist Quiz';
        if (kicker.dataset) delete kicker.dataset.mode;
      }
      if (title) title.textContent = I18N ? tr('plChalTitle') : 'Playlist challenge';
      $('#challengeRules').innerHTML = I18N
        ? tr('plChalRules', { n: plIncoming.total })
        : (plIncoming.total + ' songs from the same playlist. Five tries each:<br>0.1s → 0.5s → 2s → 8s → 15s.');
      $('#challengeMessage').textContent = I18N
        ? tr('plChalFriendScored', { s: plIncoming.score, t: plIncoming.total })
        : ('Your friend scored ' + plIncoming.score + '/' + plIncoming.total + ' on this playlist. Can you beat them?');
      return true;
    }
    if (isArtist) {
      const incoming = window.ArtistDetective ? window.ArtistDetective.parseChallenge(location.hash) : null;
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = false;
      $('#acceptChallenge').hidden = !incoming;
      $('#acceptChallenge').disabled = false;
      $('#acceptChallenge').textContent = I18N ? tr('acceptChallenge') : 'Accept challenge';
      if (kicker) {
        kicker.textContent = I18N ? tr('modeLinkDetective') : 'Artist Detective';
        kicker.dataset.mode = 'artist';
      }
      if (title) title.textContent = I18N ? tr('chArtistTitle') : 'Mystery artist challenge';
      $('#challengeRules').innerHTML = incoming
        ? (I18N ? tr('chArtistRules') : 'Same mystery artist. Up to 10 tries.<br>Use 6 clues (Debut, Type, Gender, Genre, Country, Rank) to solve it faster!')
        : (I18N ? tr('chArtistRulesInvalid') : 'Mystery artist deduction challenge.<br>Ask your friend for a valid challenge link.');
      $('#challengeMessage').textContent = !incoming
        ? (I18N ? tr('chInvalidLink') : 'This challenge link is invalid or uses an unsupported version. Ask your friend for a new link.')
        : incoming.won
        ? (I18N ? tr('chArtistMsgWon', { n: incoming.tries, unit: incoming.tries === 1 ? 'try' : 'tries' }) : ('Your friend solved this Mystery Artist in ' + incoming.tries + (incoming.tries === 1 ? ' try. ' : ' tries. ') + 'Can you beat them?'))
        : (I18N ? tr('chArtistMsgLost') : 'Your friend was stumped by this Mystery Artist. Can you solve it?');
      return true;
    }
    if (isDuel) {
      const incoming = window.ReleaseDuel ? window.ReleaseDuel.parseChallenge(location.hash) : null;
      const duelModeLabel = incoming && incoming.kind === 'streams'
        ? (I18N ? tr('duelTabStreams') : 'Spotify Streams')
        : (I18N ? tr('duelTabYear') : 'Release Year');
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = false;
      $('#acceptChallenge').hidden = !incoming;
      $('#acceptChallenge').disabled = false;
      $('#acceptChallenge').textContent = I18N ? tr('chDuelAccept') : 'Accept duel';
      if (kicker) {
        kicker.textContent = incoming ? ('Music Duel · ' + duelModeLabel) : 'Music Duel';
        kicker.dataset.mode = 'duel';
      }
      if (title) title.textContent = I18N ? tr('chDuelTitle') : 'Friend duel';
      $('#challengeRules').innerHTML = incoming
        ? (I18N ? tr('chDuelRules', { n: incoming.score }) : ('Exact same song sequence as your friend.<br>Beat their score of ' + incoming.score + ' to win!'))
        : (I18N ? tr('chDuelRulesInvalid') : 'Head-to-head music duel.<br>Ask your friend for a valid duel link.');
      $('#challengeMessage').textContent = !incoming
        ? (I18N ? tr('chInvalidLink') : 'This challenge link is invalid or uses an unsupported version. Ask your friend for a new link.')
        : (I18N ? tr('chDuelMsg', { n: incoming.score, deck: duelModeLabel }) : ('Your friend scored ' + incoming.score + ' in ' + duelModeLabel + ' Duel. Can you beat them?'));
      return true;
    }
    if (kicker) {
      kicker.textContent = I18N ? tr('chSongKicker') : 'Song Challenge';
      if (kicker.dataset) delete kicker.dataset.mode;
    }
    if (title) title.textContent = I18N ? tr('chFriendTitle') : 'Friend challenge';
    const incoming = isRun
      ? window.TrackChallenge.parseRun(location.hash)
      : window.TrackChallenge.parse(location.hash);
    $('#lobby').hidden = true;
    $('#challengeIntro').hidden = false;
    $('#acceptChallenge').hidden = !incoming;
    $('#acceptChallenge').textContent = I18N ? tr('acceptChallenge') : 'Accept challenge';
    const count = incoming && isRun ? incoming.ids.length : 1;
    $('#challengeRules').innerHTML = isRun && incoming
      ? (I18N ? tr('chRunRules', { n: count, unit: count === 1 ? 'song' : 'songs' }) : (count + (count === 1 ? ' song. Five tries. ' : ' songs. Five tries each. ') + 'Same recordings, same clip lengths:<br>0.1s → 0.5s → 2s → 8s → 15s.'))
      : (I18N ? tr('chSongRules') : 'One song. Five tries. Same recording, same clip lengths:<br>0.1s → 0.5s → 2s → 8s → 15s.');
    $('#challengeMessage').textContent = !incoming
      ? (I18N ? tr('chInvalidLink') : 'This challenge link is invalid or uses an unsupported version. Ask your friend for a new link.')
      : isRun
      ? (I18N ? tr('chRunMsg', { desc: window.TrackChallenge.describeRun(incoming.results) }) : ('Your friend scored ' + window.TrackChallenge.describeRun(incoming.results) + '. Can you beat them?'))
      : (I18N ? tr('chSongMsg', { desc: window.TrackChallenge.describe(incoming.result) }) : ('Your friend ' + window.TrackChallenge.describe(incoming.result) + '. Can you beat them?'));
    return true;
  }

  /* ================= statistik ================= */

  // statistik per kombinasi filter; tiap sesi yang tuntas dihitung
  const statKey = () => 'tl:stats:' + filterKey();
  const blankStats = () => ({ runs: 0, total: 0, best: 0, perfect: 0, dist: [0, 0, 0, 0, 0, 0] });

  function recordStats() {
    if (S.custom || S.challenge || S.runChallenge || S.daily) return;   // mode kustom tak masuk statistik harian
    const st = Object.assign(blankStats(), LS.get(statKey(), {}));
    const sc = score();
    st.runs++;
    st.total += sc;
    st.dist[sc]++;
    st.best = Math.max(st.best, sc);
    if (sc === STAGES) st.perfect++;
    LS.set(statKey(), st);
  }

  function allClassicStats() {
    const agg = blankStats();
    let filtersUsed = 0;
    const seen = new Set();
    const accumulate = (key) => {
      if (!key || seen.has(key)) return;
      seen.add(key);
      const raw = LS.get(key);
      if (!raw || !raw.runs) return;
      filtersUsed++;
      agg.runs += raw.runs || 0;
      agg.total += raw.total || 0;
      agg.best = Math.max(agg.best, raw.best || 0);
      agg.perfect += raw.perfect || 0;
      for (let i = 0; i <= STAGES; i++) agg.dist[i] += (raw.dist && raw.dist[i]) || 0;
    };
    try {
      if (typeof localStorage !== 'undefined' && typeof localStorage.length === 'number' && typeof localStorage.key === 'function') {
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && k.startsWith('tl:stats:gl:')) accumulate(k);
        }
      }
    } catch (e) {}
    for (const g in GENRES) {
      for (const e in ERAS) accumulate('tl:stats:gl:' + g + ':' + e);
    }
    accumulate('tl:stats:gl:' + S.genre + ':' + S.era);
    return { ...agg, filtersUsed };
  }

  let statsTab = 'overall';
  let searchScrollTimer = 0;
  let searchScrollRaf = 0;
  let isSearchingActive = false;
  let searchKeyboardOpen = false;
  let searchMaxViewportH = 0;
  function isMobileSearchViewport() {
    try {
      return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 760px)').matches;
    } catch (e) { return false; }
  }
  function cancelMobileScrollAnim() {
    if (searchScrollRaf && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(searchScrollRaf);
    }
    searchScrollRaf = 0;
  }
  function animateMobileScrollTo(targetY, durationMs, onDone) {
    cancelMobileScrollAnim();
    if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') {
      if (onDone) onDone();
      return;
    }
    const startY = Math.max(0, Math.round(window.scrollY || window.pageYOffset || 0));
    const endY = Math.max(0, Math.round(targetY || 0));
    const delta = endY - startY;
    if (!settings.anim || durationMs <= 0 || Math.abs(delta) <= 2 || typeof requestAnimationFrame !== 'function') {
      window.scrollTo(0, endY);
      if (onDone) onDone();
      return;
    }
    const startTime = (typeof performance !== 'undefined' && performance.now) ? performance.now() : Date.now();
    const step = (nowTs) => {
      const now = (typeof nowTs === 'number' && nowTs > 0) ? nowTs : Date.now();
      const t = Math.min(1, Math.max(0, (now - startTime) / durationMs));
      const eased = 1 - Math.pow(1 - t, 3);
      window.scrollTo(0, Math.round(startY + delta * eased));
      if (t < 1) {
        searchScrollRaf = requestAnimationFrame(step);
      } else {
        searchScrollRaf = 0;
        window.scrollTo(0, endY);
        if (onDone) onDone();
      }
    };
    searchScrollRaf = requestAnimationFrame(step);
  }
  function setSearchingMode(on) {
    const active = !!on;
    if (active) {
      isSearchingActive = true;
      if (document.body && document.body.classList && typeof document.body.classList.toggle === 'function') {
        document.body.classList.toggle('is-searching', true);
      }
      return;
    }
    clearTimeout(searchScrollTimer);
    const removeRunwayClass = () => {
      if (!isSearchingActive && document.body && document.body.classList && typeof document.body.classList.toggle === 'function') {
        document.body.classList.toggle('is-searching', false);
      }
    };
    if (!isSearchingActive) {
      cancelMobileScrollAnim();
      removeRunwayClass();
      return;
    }
    isSearchingActive = false;
    searchKeyboardOpen = false;
    const curY = (typeof window !== 'undefined' && (window.scrollY || window.pageYOffset)) || 0;
    if (isMobileSearchViewport() && typeof window !== 'undefined' && typeof window.scrollTo === 'function' && curY > 2) {
      // Keep body.is-searching (padding-bottom: 52vh) alive during the 260ms
      // cubic-eased scroll back to top: 0, then remove it on completion.
      animateMobileScrollTo(0, 260, removeRunwayClass);
    } else {
      cancelMobileScrollAnim();
      removeRunwayClass();
    }
  }
  function scrollSearchIntoView(inputEl, immediate) {
    if (!inputEl || !isMobileSearchViewport()) return;
    if (typeof window !== 'undefined') {
      const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight || 0;
      if (vh > searchMaxViewportH) searchMaxViewportH = vh;
    }
    setSearchingMode(true);
    if (typeof window === 'undefined' || typeof window.scrollTo !== 'function') return;
    const card = (typeof inputEl.closest === 'function' && inputEl.closest('.guess-card, .ag-top-card')) || inputEl;
    const doScroll = (instant) => {
      if (!card || typeof card.getBoundingClientRect !== 'function') return;
      const rect = card.getBoundingClientRect();
      if (rect.top >= 6 && rect.top <= 24) return;
      const targetTop = Math.max(0, Math.round((window.scrollY || window.pageYOffset || 0) + rect.top - 12));
      animateMobileScrollTo(targetTop, instant ? 0 : 260);
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => doScroll(!!immediate));
    else doScroll(!!immediate);
    clearTimeout(searchScrollTimer);
    searchScrollTimer = setTimeout(() => {
      if (document.activeElement === inputEl && !searchScrollRaf) doScroll(false);
    }, 320);
  }
  const SONG_STREAK_KEY = 'tl:song:streak';
  const CUSTOM_STREAK_KEY = 'tl:custom:streak';
  let lastStreak = null;
  function streakKey(mode) {
    if (mode === 'classic') return SONG_STREAK_KEY;
    if (mode === 'custom') return CUSTOM_STREAK_KEY;
    if (S.challenge || S.runChallenge || S.daily) return '';
    return S.custom ? CUSTOM_STREAK_KEY : SONG_STREAK_KEY;
  }
  function songStreak(mode) {
    const key = streakKey(mode);
    if (!key) return { current: 0, best: 0 };
    const d = LS.get(key, {});
    const current = Number.isInteger(d && d.current) && d.current >= 0 ? d.current : 0;
    const best = Number.isInteger(d && d.best) && d.best >= current ? d.best : current;
    return { current, best };
  }
  function updateSongStreak(won) {
    const key = streakKey();
    if (!key) return null;
    const prev = songStreak();
    const current = won ? prev.current + 1 : 0;
    const best = Math.max(prev.best, current);
    LS.set(key, { current, best });
    return { current, best, isNewBest: won && current > prev.best && current >= 2 };
  }

  const BADGE_SVG = {
    note: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 17.5a2.5 2.5 0 1 1-2-2.45V7l11-2v10.5a2.5 2.5 0 1 1-2-2.45V8.4L9 9.8v7.7Z" fill="currentColor"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13 2 4.5 13h6l-1 9L19.5 11h-6l-.5-9Z" fill="currentColor"/></svg>',
    heart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5s-7.5-4.7-9.2-9.1C1.4 7.8 4 4.5 7.4 4.5c2 0 3.5 1.1 4.6 2.6 1.1-1.5 2.6-2.6 4.6-2.6 3.4 0 6 3.3 4.6 6.9-1.7 4.4-9.2 9.1-9.2 9.1Z" fill="currentColor"/></svg>',
    shield: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 5 6v6c0 4.6 3 7.8 7 9 4-1.2 7-4.4 7-9V6l-7-3Zm-1.1 12.2L7.7 12l1.4-1.4 1.8 1.8 4-4 1.4 1.4-5.4 5.4Z" fill="currentColor"/></svg>',
    crown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18l-1.5-10-4.5 4-3-6-3 6-4.5-4L3 18Z" fill="currentColor"/></svg>',
    flame: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.5 2.5c.6 3.5-2.6 5.2-2.6 8.2 0 1.4 1 2.4 2.2 2.4 1.5 0 2.6-1.4 2.6-3.4 2.5 1.9 3.8 4.6 3.8 7.3A6.5 6.5 0 0 1 5.5 17c0-4 2.6-7.6 7-14.5Z" fill="currentColor"/></svg>',
    disc: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="2.8" fill="currentColor"/></svg>',
    list: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 6.5h12M3.5 11.5h10M3.5 16.5h6.5M18 16.5V7.5l3-1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="15.5" cy="17" r="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    cal: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8 3v4M16 3v4M3 10h18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    trophy: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4h10v5a5 5 0 0 1-10 0V4ZM4 5h3v3a3 3 0 0 1-3-3Zm13 0h3a3 3 0 0 1-3 3V5ZM12 14v6M8 20h8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    spark: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2 2.4 7.2L22 12l-7.6 2.8L12 22l-2.4-7.2L2 12l7.6-2.8L12 2Z" fill="currentColor"/></svg>',
    medal: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="14" r="6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 3h6l-1.5 5h-3L9 3Zm3 9.2 1 1.9 2.1.3-1.5 1.4.4 2.1-2-1-2 1 .4-2.1-1.5-1.4 2.1-.3 1-1.9Z" fill="currentColor"/></svg>',
    lens: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.2" fill="none" stroke="currentColor" stroke-width="2"/><path d="m15.9 15.9 4.9 4.9" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    star: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m12 2.8 2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17l-5.6 3 1.1-6.2L3 9.4l6.2-.9L12 2.8Z" fill="currentColor"/></svg>',
    ribbon: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="9" r="5.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m8.5 14-1.5 7 5-2.5 5 2.5-1.5-7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.8" fill="currentColor"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8" fill="currentColor"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8" fill="currentColor"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8" fill="currentColor"/></svg>',
    reel: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="4.5" width="18" height="15" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M9 4.5v15M15 4.5v15" stroke="currentColor" stroke-width="1.6"/><circle cx="6" cy="12" r="1.2" fill="currentColor"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/><circle cx="18" cy="12" r="1.2" fill="currentColor"/></svg>',
    pixel: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M3.5 9.5h17M3.5 14.5h17M9.5 3.5v17M14.5 3.5v17" stroke="currentColor" stroke-width="1.35" opacity=".75"/></svg>',
    film: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m10 9.2 5.2 2.8-5.2 2.8V9.2Z" fill="currentColor"/></svg>',
    scissors: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 11.5a5.5 5.5 0 0 1 11 0v1.5a5.5 5.5 0 0 1-11 0v-1.5Z" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M6 10.5c.8-4.2 3.2-6.5 6-6.5 3.2 0 5.6 2.1 6.2 5.8-2.2-1.6-4.4-2.2-6.6-1.8-2.2.4-3.8 1.2-5.6 2.5Z" fill="currentColor" opacity=".4"/><path d="M4.5 20.5c1.5-2.7 4.2-4 7.5-4s6 1.3 7.5 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="m8.2 12.2 2.5 2.5 5.1-5.4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    lyric: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 6.5h15M4.5 11.5h11M4.5 16.5h12.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="18.5" cy="16.5" r="2" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
    mic: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="9" y="3" width="6" height="10" rx="3" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M5.5 10.5a6.5 6.5 0 0 0 13 0M12 17v3.5M8.5 20.5h7" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>'
  };

  const achQueue = [];
  let achTimer = 0, achHideTimer = 0, achActive = false;

  function showNextAchievement() {
    const box = $('#achToast');
    if (!box) { achQueue.length = 0; achActive = false; return; }
    if (!achQueue.length) { achActive = false; return; }
    achActive = true;
    const def = achQueue.shift();
    const bName = I18N ? tr('badge_' + def.id + '_name') : def.name;
    const bDesc = I18N ? tr('badge_' + def.id + '_desc') : def.desc;
    const ico = $('#achToastIco');
    if (ico) ico.innerHTML = BADGE_SVG[def.icon] || BADGE_SVG.trophy;
    const titleEl = $('#achToastTitle');
    if (titleEl) titleEl.textContent = bName;
    const descEl = $('#achToastDesc');
    if (descEl) descEl.textContent = bDesc;
    if (box.dataset) box.dataset.theme = def.theme || 'emerald';
    box.classList.remove('is-show');
    box.hidden = false;
    void box.offsetWidth;
    box.classList.add('is-show');
    playSfx('achievement');
    clearTimeout(achTimer);
    clearTimeout(achHideTimer);
    achTimer = setTimeout(() => {
      box.classList.remove('is-show');
      achHideTimer = setTimeout(() => {
        box.hidden = true;
        showNextAchievement();
      }, 340);
    }, 4200);
  }

  function dismissAchievementToast() {
    const box = $('#achToast');
    clearTimeout(achTimer);
    clearTimeout(achHideTimer);
    if (box) { box.classList.remove('is-show'); box.hidden = true; }
    achQueue.length = 0;
    achActive = false;
  }

  function announceBadges(added) {
    if (!added || !added.length) return;
    if (!$('#achToast')) {
      toast(added.map((b) => b.name).join(', '));
      return;
    }
    for (const def of added) achQueue.push(def);
    if (!achActive) showNextAchievement();
  }

  function unlockBadges(ids, notify = true) {
    const B = window.TuneUpBadges;
    if (!B) return [];
    const added = B.unlock(localStorage, ids);
    if (notify && added.length) announceBadges(added);
    return added;
  }

  function syncBadges(notify = false) {
    const B = window.TuneUpBadges;
    if (!B) return [];
    const hub = dailyHubStats();
    const mgStats = LS.get('tl:mg:stats', {}) || {};
    const mgGames = (mgStats && mgStats.games && typeof mgStats.games === 'object') ? mgStats.games : {};
    const factBest = Math.max(Number(LS.get('tl:fact:best', 0)) || 0, Number(mgGames.fact && mgGames.fact.best) || 0);
    const added = B.syncFromStats(localStorage, {
      classic: allClassicStats(),
      songStreakBest: songStreak('classic').best,
      daily: dailyStats(),
      dailyHub: {
        played: Math.max(hub.played, Number(mgStats.hubPlayed) || 0),
        bestScore: Math.max(hub.bestScore, Number(mgStats.hubBestScore) || 0),
        bestStreak: hub.best
      },
      duel: duelStats(),
      artist: artistStats(),
      mini: {
        factBest,
        games: mgGames,
        cover1: Number(mgStats.cover1) || 0,
        mv1: Number(mgStats.mv1) || 0,
        hair1: Number(mgStats.hair1) || 0,
        lyric1: Number(mgStats.lyric1) || 0,
        finish3: Number(mgStats.finish3) || 0
      }
    });
    if (notify && added.length) announceBadges(added);
    return added;
  }

  function checkRunBadges(won) {
    const B = window.TuneUpBadges;
    if (!B) return;
    const earned = [];
    if (won) earned.push('firstwin');
    if (won && !S.challenge && !S.runChallenge && S.guesses.length === 1) earned.push('sniper');
    if (won && !S.challenge && !S.runChallenge && S.guesses.length === TRIES) earned.push('clutch');
    if (won && !S.daily && !S.custom && !S.challenge && !S.runChallenge && S.stage === STAGES - 1) {
      earned.push('impossible');
    }
    if (S.runDone && !S.daily && !S.challenge && !S.runChallenge && stageCount() === STAGES && score() === STAGES) {
      earned.push('sweep');
    }
    if (S.runDone && S.custom && S.custom.kind === 'spotify') {
      earned.push('playlist');
    }
    const added = earned.length ? B.unlock(localStorage, earned) : [];
    const synced = syncBadges(false);
    announceBadges(added.concat(synced));
  }

  let stopDuel = null, stopDuelAudio = null, syncDuelVolume = null, duelEnded = () => false, launchDuelChallenge = null, launchDuelMode = null, clearDuelFreeRuns = null;
  let stopArtistGame = null, stopArtistAudio = null, syncArtistVolume = null, launchArtistChallenge = null, launchArtistMode = null, clearArtistFreeRun = null;
  let dailyHubSongCb = null, launchDailyDuelForHub = null, launchDailyArtistForHub = null, searchArtistRoster = null;
  const songHubRuns = Object.create(null);
  function syncBackButton(el, isDailyHub) {
    if (!el) return;
    if (el.dataset) el.dataset.dailyBack = isDailyHub ? '1' : '0';
    const key = isDailyHub ? 'backToDaily' : 'changeMode';
    if (I18N && typeof I18N.setBtnLabelKeepSvg === 'function') {
      I18N.setBtnLabelKeepSvg(el, key);
    } else if (el.childNodes) {
      const lbl = isDailyHub ? 'Back to Daily' : 'Change mode';
      for (let i = 0; i < el.childNodes.length; i++) {
        const n = el.childNodes[i];
        if (n.nodeType === 3 && n.textContent.trim()) { n.textContent = ' ' + lbl + ' '; break; }
      }
    }
  }

  // Susun kipas sampul album (maks. 3 sampul unik) atau satu sampul + piringan vinyl
  function renderRunFan(el, arts) {
    if (!el) return;
    const raw = [];
    for (const src of arts) if (src && raw.indexOf(src) < 0) raw.push(src);
    const list = raw.slice(0, 3);
    if (!list.length) {
      el.hidden = true;
      el.innerHTML = '';
      el.className = 'run-fan';
      return;
    }
    el.hidden = false;
    if (list.length === 1) {
      el.className = 'run-fan single';
      el.innerHTML =
        '<span class="fan-disc" aria-hidden="true"></span>' +
        '<img class="fan-card f2" src="' + esc(list[0]) + '" alt="">';
      return;
    }
    // Tempatkan sampul terbaik (index 0) di kartu depan tengah (f2)
    const ordered = list.length === 3 ? [list[1], list[0], list[2]] : [list[1], list[0]];
    const slots = list.length === 3 ? ['f1', 'f2', 'f3'] : ['f1', 'f2'];
    el.className = 'run-fan count-' + list.length;
    el.innerHTML =
      '<span class="fan-disc" aria-hidden="true"></span>' +
      ordered.map((src, idx) =>
        '<img class="fan-card ' + slots[idx] + '" src="' + esc(src) + '" alt="">'
      ).join('');
  }

  let summaryAudio = null, summaryKey = '', summaryEpoch = 0;
  const summarySongs = new Map();
  const summaryPos = new Map();

  function setSummaryBtnState(key, state) {
    [].forEach.call(document.querySelectorAll('.runlist.run-shelf li'), (li) => {
      const btn = li.querySelector('.run-playbtn');
      const on = !!(btn && btn.dataset.sKey === key && state !== 'idle');
      li.classList.toggle('is-playing', state === 'playing' && on);
      if (btn) btn.dataset.s = on ? state : 'idle';
    });
  }

  function stopSummaryPreview(resetPos = false) {
    summaryEpoch++;
    const prevKey = summaryKey;
    summaryKey = '';
    if (resetPos) summaryPos.clear();
    if (summaryAudio) {
      if (!resetPos && prevKey && Number.isFinite(summaryAudio.currentTime) && !summaryAudio.ended && summaryAudio.currentTime > 0.05) {
        summaryPos.set(prevKey, summaryAudio.currentTime);
      }
      try { summaryAudio.pause(); } catch (e) {}
    }
    setSummaryBtnState('', 'idle');
    clearMediaSessionState('paused');
  }

  function syncSummaryVolume() {
    if (summaryAudio) summaryAudio.volume = S.muted ? 0 : S.vol;
  }

  async function toggleSummaryPreview(key) {
    const song = summarySongs.get(key);
    if (!song) return;
    if (summaryKey === key && summaryAudio && !summaryAudio.paused) {
      stopSummaryPreview();
      return;
    }
    if (typeof Audio !== 'function') return;
    stopAudio();
    if (stopDuelAudio) stopDuelAudio();
    if (stopArtistAudio) stopArtistAudio();
    stopSummaryPreview();

    const ticket = ++summaryEpoch;
    summaryKey = key;
    setSummaryBtnState(key, 'loading');
    if (song.art && key.startsWith('duel:')) {
      setAmbientArt(song.art);
      const activeBg = $('#artBgDuel');
      if (activeBg) { activeBg.style.backgroundImage = 'url("' + song.art + '")'; activeBg.classList.add('on'); }
    }

    try {
      let preview = (song.pre && song.pre.preview) || '';
      if (!preview && song.slug) {
        const cached = LS.get('tl:trk5:' + song.slug);
        if (cached && cached.exp > Date.now() && cached.preview) preview = cached.preview;
      }
      if (!preview) {
        const meta = await resolve(song);
        preview = meta && meta.preview;
      }
      if (ticket !== summaryEpoch || !preview) {
        if (ticket === summaryEpoch) stopSummaryPreview();
        return;
      }
      if (!summaryAudio) {
        summaryAudio = new Audio();
        summaryAudio.preload = 'auto';
        summaryAudio.addEventListener('ended', () => {
          if (summaryKey) summaryPos.delete(summaryKey);
          if (summaryKey) stopSummaryPreview();
        });
        summaryAudio.addEventListener('pause', () => {
          if (summaryKey && !summaryAudio.ended) stopSummaryPreview();
        });
        summaryAudio.addEventListener('error', () => {
          if (summaryKey) { stopSummaryPreview(); toast(I18N ? tr('toastPreviewUnavailable') : 'Preview unavailable for this track.'); }
        });
      }
      syncSummaryVolume();
      const switchedSrc = summaryAudio.src !== preview;
      if (switchedSrc) summaryAudio.src = preview;
      const resumeAt = summaryPos.get(key) || 0;
      const applyResume = () => {
        if (ticket !== summaryEpoch || !(resumeAt > 0.05)) return;
        try {
          const cap = Number.isFinite(summaryAudio.duration) ? Math.max(0, summaryAudio.duration - 0.3) : resumeAt;
          summaryAudio.currentTime = Math.min(resumeAt, cap);
        } catch (e) {}
      };
      if (resumeAt > 0.05) {
        if (!switchedSrc || summaryAudio.readyState >= 1) applyResume();
        else summaryAudio.addEventListener('loadedmetadata', applyResume, { once: true });
      } else {
        try { summaryAudio.currentTime = 0; } catch (e) {}
      }
      await summaryAudio.play();
      if (ticket !== summaryEpoch) {
        try { summaryAudio.pause(); } catch (e) {}
        return;
      }
      setSummaryBtnState(key, 'playing');
      claimAudioFocus({
        title: song.title || 'TuneUp',
        artist: song.artist || 'TuneUp',
        art: (song.pre && song.pre.art) || (findSong(song.slug) && findSong(song.slug).art) || '',
        onPlay: () => toggleSummaryPreview(key),
        onPause: () => stopSummaryPreview()
      });
    } catch (e) {
      if (ticket === summaryEpoch) {
        stopSummaryPreview();
        toast(I18N ? tr('toastPreviewError') : 'Could not play preview.');
      }
    }
  }

  function renderShelfCard(item) {
    const cls = item.kosong ? 'kosong' : (item.won ? 'win' : 'lose');
    const thumb = item.art
      ? '<img class="thumb" src="' + esc(item.art) + '" alt="">'
      : '<span class="thumb ph"></span>';
    const playHtml = item.playKey
      ? '<button class="run-playbtn" type="button" data-s="idle" data-s-key="' + esc(item.playKey) + '" aria-label="' + esc('Play preview: ' + item.title) + '">' +
          '<svg class="ico-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.53.85l10-6.5a1 1 0 0 0 0-1.7l-10-6.5A1 1 0 0 0 8 5.5Z"/></svg>' +
          '<svg class="ico-pause" viewBox="0 0 24 24" aria-hidden="true"><rect x="6.5" y="5" width="4" height="14" rx="1.4"/><rect x="13.5" y="5" width="4" height="14" rx="1.4"/></svg>' +
          '<svg class="ico-load" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="12 38"/></svg>' +
        '</button>'
      : '';
    const badge = item.badge
      ? '<span class="at">' + esc(item.badge) + '</span>'
      : '';
    return '<li class="' + cls + (item.playKey ? ' has-preview' : '') + '" data-diff="' + esc(item.diff || 'easy') + '">' +
      '<div class="run-artwrap">' + thumb + '<span class="lvl">' + esc(item.lvl) + '</span>' + playHtml + badge + '</div>' +
      '<span class="txt"><b>' + esc(item.title) + '</b>' +
      (item.artist ? '<small>' + esc(item.artist) + '</small>' : '') +
      '</span></li>';
  }

  function applyShelfAttrs(el, count) {
    if (!el || !el.dataset) return;
    el.dataset.count = String(count);
    el.dataset.odd = (count >= 3 && count % 2 === 1) ? 'true' : 'false';
    el.dataset.many = count > STAGES ? 'true' : 'false';
  }

  const MULTI_CHECK_SVG = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.2 8.3 6.5 11.6 12.8 4.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  function closeFilterMenus() {
    let closed = false;
    ['genre', 'era'].forEach((field) => {
      const wrap = $('#' + field + 'Drop');
      const btn = $('#' + field + 'Btn');
      const menu = $('#' + field + 'Menu');
      if (menu && !menu.hidden) { menu.hidden = true; closed = true; }
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (wrap && wrap.classList) wrap.classList.remove('is-open');
    });
    return closed;
  }

  /* ================= UI ================= */

  const volDockEl = $('#volDock');
  function dockVolume(slotSel) {
    const vol = volDockEl || $('#volDock');
    const slot = $(slotSel);
    if (vol && slot && typeof slot.appendChild === 'function' && vol.parentNode !== slot) {
      slot.appendChild(vol);
    }
  }
  const UI = {
    q: $('#q'), dd: $('#dd'), track: $('#track'),
    wave: $('#trackWave'), fill: $('#trackFill'), seams: $('#trackSeams'), headEl: $('#trackHead'),
    play: $('#play'), out: $('#readout'), st: $('#status'),
    skipBtn: $('#skip'), skipLabel: $('#skipLabel'),
    sel: -1, list: [],

    /* --- kontrol lobi --- */
    buildControls() {
      const setupFilter = (field, opts, validKeys, save, labelOf) => {
        const cur = normalizeMulti(S[field], validKeys);
        S[field] = cur;
        const sel = $('#' + field);
        if (sel) {
          sel.innerHTML = '';
          for (const k in opts) {
            const o = document.createElement('option');
            o.value = k;
            o.textContent = labelOf ? labelOf(k) : (opts[k].label || opts[k]);
            o.selected = k === cur;
            sel.appendChild(o);
          }
          sel.dataset.on = cur === 'all' ? '0' : '1';
          sel.onchange = () => {
            const next = normalizeMulti(sel.value, validKeys);
            LS.set(save, next); S[field] = next;
            switchRun();
            UI.buildControls(); UI.refreshLobby();
          };
        }

        const wrap = $('#' + field + 'Drop');
        const btn = $('#' + field + 'Btn');
        const menu = $('#' + field + 'Menu');
        if (!btn || !menu) return;

        const renderMenu = () => {
          const val = normalizeMulti(S[field], validKeys);
          const picked = parseMulti(val, validKeys);
          const pickedSet = new Set(picked);
          const isAll = picked.length === 0;
          btn.dataset.on = isAll ? '0' : '1';
          const lblEl = typeof btn.querySelector === 'function' ? btn.querySelector('.multi-lbl') : null;
          const lblTxt = formatMulti(val, validKeys, labelOf, 2);
          if (lblEl) lblEl.textContent = lblTxt;
          else btn.textContent = lblTxt;
          btn.title = picked.length > 2 ? picked.map(labelOf).join(', ') : '';

          if (sel) {
            sel.dataset.on = isAll ? '0' : '1';
            if (isAll || picked.length === 1) sel.value = isAll ? 'all' : picked[0];
          }

          const doneLbl = I18N ? tr('multiDone') : 'Done';
          const countLbl = picked.length
            ? (I18N ? tr('multiSelected', { n: picked.length }) : (picked.length + ' selected'))
            : '';
          const rows = [
            '<button type="button" class="multi-opt multi-opt-all' + (isAll ? ' is-on' : '') + '" role="option" data-val="all" aria-selected="' + isAll + '">' +
              '<span class="multi-check" aria-hidden="true">' + MULTI_CHECK_SVG + '</span>' +
              '<span>' + esc(labelOf('all')) + '</span></button>',
            '<div class="multi-sep" role="separator"></div>'
          ];
          validKeys.forEach((k) => {
            const on = pickedSet.has(k);
            rows.push(
              '<button type="button" class="multi-opt' + (on ? ' is-on' : '') + '" role="option" data-val="' + esc(k) + '" aria-selected="' + on + '">' +
                '<span class="multi-check" aria-hidden="true">' + MULTI_CHECK_SVG + '</span>' +
                '<span>' + esc(labelOf(k)) + '</span></button>'
            );
          });
          rows.push(
            '<div class="multi-foot">' +
              (countLbl ? '<span class="multi-count">' + esc(countLbl) + '</span>' : '') +
              '<button type="button" class="multi-done" data-multi-done>' + esc(doneLbl) + '</button>' +
            '</div>'
          );
          menu.innerHTML = rows.join('');
        };

        renderMenu();
        btn.onclick = () => {
          const willOpen = menu.hidden;
          closeFilterMenus();
          if (willOpen) {
            menu.hidden = false;
            btn.setAttribute('aria-expanded', 'true');
            if (wrap && wrap.classList) wrap.classList.add('is-open');
          }
        };
        menu.onclick = (e) => {
          if (e.target && typeof e.target.closest === 'function' && e.target.closest('[data-multi-done]')) {
            closeFilterMenus();
            btn.focus();
            return;
          }
          const opt = e.target && typeof e.target.closest === 'function' ? e.target.closest('[data-val]') : null;
          if (!opt) return;
          const k = opt.dataset.val;
          const next = toggleMulti(S[field], k, validKeys);
          LS.set(save, next);
          S[field] = next;
          switchRun();
          renderMenu();
          UI.refreshLobby();
          if (k === 'all') { closeFilterMenus(); btn.focus(); }
        };
      };
      setupFilter('genre', GENRES, GENRE_KEYS, 'tl:genre', genreLabel);
      setupFilter('era',   ERAS,   ERA_KEYS,   'tl:era',   eraLabel);
    },

    /* --- rangkaian tahap --- */
    steps(host, live) {
      host.innerHTML = '';
      const count = stageCount();
      const isSpotify = !!(S.custom && S.custom.kind === 'spotify');
      host.hidden = !!(S.challenge || S.daily);
      if ($('#dailyGameBadge')) {
        const showSpBadge = isSpotify;
        $('#dailyGameBadge').hidden = !S.daily && !S.challenge && !showSpBadge;
        if (S.daily) $('#dailyGameBadge').textContent = I18N ? tr('dailyBadgePill') : 'Daily Challenge · 1 song';
        else if (S.challenge) $('#dailyGameBadge').textContent = I18N ? tr('friendBadgePill') : 'Friend Challenge · 1 song';
        else if (showSpBadge) {
          const played = S.stages.filter((x) => x && x.done).length;
          const kindLbl = S.custom.spotifyType === 'album' ? 'Album' : 'Playlist';
          const totalInList = S.custom.songs.length;
          const countPart = count < totalInList
            ? (count + ' of ' + totalInList + ' songs')
            : (count + (count === 1 ? ' song' : ' songs'));
          const txt = kindLbl + ' · ' + countPart + (played ? ' · Score ' + score() + '/' + played : '');
          const cov = S.custom.cover && /^https:\/\//.test(S.custom.cover) ? S.custom.cover : '';
          $('#dailyGameBadge').innerHTML = (cov ? '<img class="sp-pill-cover" src="' + esc(cov) + '" alt="">' : '') +
            '<span>' + esc(txt) + '</span>';
        }
      }
      if (S.challenge || S.daily) return;
      const artistMode = S.runChallenge ? !!S.runChallenge.artistId : !!S.custom;
      const many = count > STAGES;
      host.classList.toggle('many', many);
      if (host.style && typeof host.style.setProperty === 'function') {
        if (!many) host.style.setProperty('--step-cols', String(Math.max(1, count)));
        else host.style.removeProperty('--step-cols');
      }

      let activeEl = null;
      for (let i = 0; i < count; i++) {
        const k = stageDiffKey(i);
        if (i > 0 && !many) { const a = el('li', 'arrow'); a.textContent = '›'; host.appendChild(a); }
        const li = el('li');
        li.dataset.k = artistMode ? 'custom' : k;
        const rec = S.stages[i];
        let mark = '';
        if (live) {
          if (rec && rec.done) { li.classList.add(rec.won ? 'win' : 'lose'); mark = rec.won ? '✓' : '✕'; }
          else if (i === S.stage) { li.classList.add('now'); activeEl = li; }
        }
        const label = artistMode ? (i + 1) : DIFFS[k].label;
        li.innerHTML = label + (mark ? ' <span class="mark">' + mark + '</span>' : '');
        host.appendChild(li);
      }
      if (many && live && activeEl && typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => {
          const targetLeft = activeEl.offsetLeft - (host.clientWidth - activeEl.offsetWidth) / 2;
          host.scrollLeft = Math.max(0, targetLeft);
        });
      }
    },

    /* --- panggung --- */
    playState(s) {
      const wasPlaying = this.play && this.play.dataset && this.play.dataset.s === 'playing';
      this.play.dataset.s = s;
      this.play.classList.toggle('playing', s === 'playing');
      const wrap = this.play && this.play.parentElement;
      if (wrap && wrap.classList && s === 'playing' && !wasPlaying) {
        wrap.classList.remove('is-burst');
        void wrap.offsetWidth;
        wrap.classList.add('is-burst');
        clearTimeout(this._burstTid);
        this._burstTid = setTimeout(() => { wrap.classList.remove('is-burst'); }, 600);
      }
      this.play.disabled = S.loading || S.audioFailed || !S.meta || (s === 'loading' && !playing);
      this.play.setAttribute('aria-busy', String(s === 'loading'));
      this.play.setAttribute('aria-label',
        s === 'loading' ? (playing ? 'Buffering audio. Stop playback' : 'Loading audio') : s === 'playing' ? 'Stop playback' : 'Play the clip');
      $('#coverPlay').disabled = this.play.disabled;
      $('#coverPlay').setAttribute('aria-busy', String(s === 'loading'));
      $('#coverPlay').setAttribute('aria-label', this.play.getAttribute('aria-label'));
      $('#coverPlay').dataset.playing = s === 'playing' ? '1' : '0';
    },
    readout(t) {
      const label = t === null ? fmt(S.done ? maxLen() : limit()) : t.toFixed(1) + 's';
      if (this.out.textContent !== label) this.out.textContent = label;
    },
    head(f) {
      if (f === null) { this.headEl.classList.remove('on'); return; }
      this.headEl.classList.add('on');
      this.headEl.style.transform = 'translate3d(' + Math.max(0, Math.min(100, f * 100)) + '%, -50%, 0)';
    },
    status(msg, err) {
      this.st.textContent = msg || '';
      this.st.classList.toggle('err', !!err);
      $('#resultAudioStatus').textContent = msg || '';
      $('#resultAudioStatus').classList.toggle('err', !!err);
      $('#resultAudioStatus').hidden = !msg;
    },
    playSweep(f, t) {
      const pEl = $('#trackPlayed');
      if (pEl) {
        const s = f === null ? 0 : Math.max(0, Math.min(1, f));
        pEl.style.transform = 'scaleX(' + s + ')';
      }
      const curEl = $('#trackCur');
      if (curEl) {
        const lbl = t === null ? '0.0s' : t.toFixed(1) + 's';
        if (curEl.textContent !== lbl) curEl.textContent = lbl;
      }
    },

    // Lobi hanya menghitung ulang kumpulan lagunya -- tidak memuat apa pun.
    // Lagu baru diambil saat tombol "Mulai main" ditekan.
    refreshLobby() {
      loadRun();
      buildPool();
      this.poolInfo();
      refreshDaily();

      const jalan = S.stages.filter(Boolean).length;
      $('#start').disabled = catalogHydrated ? !S.pool.length : false;
      $('#start').textContent = S.runDone ? (I18N ? tr('seeResult') : 'See result')
        : (jalan || S.guesses.length ? (I18N ? tr('continueBtn') : 'Continue') : (I18N ? tr('start') : 'Start'));
      const duelSub = $('#duelLobbySub');
      if (duelSub) {
        const bestDuel = duelStats().best;
        duelSub.textContent = bestDuel > 0
          ? (I18N ? tr('duelSubBest', { n: bestDuel }) : ('Spotify streams & release year · Best ' + bestDuel))
          : (I18N ? tr('duelSub') : 'Spotify streams & release year');
      }
      const artistSub = $('#artistLobbySub');
      if (artistSub) {
        const st = artistStats();
        artistSub.textContent = st.best > 0
          ? (I18N ? tr('artistSubBest', { n: st.best }) : ('6 clues · Best streak ' + st.best))
          : (st.won > 0
            ? (I18N ? tr('artistSubWon', { n: st.won }) : ('6 clues · Solved ' + st.won))
            : (I18N ? tr('artistSub') : 'Deduce the mystery artist from 6 clues'));
      }
    },

    lobby(opts = {}) {
      const skipRoute = !!(opts && opts.skipRoute);
      const replaceRoute = !!(opts && opts.replaceRoute);
      if (typeof clearNextPreload === 'function') clearNextPreload();
      stopAudio();
      if (stopDuel) stopDuel();
      if (stopArtistGame) stopArtistGame();
      clearAmbientArt();
      $('#challengeIntro').hidden = true;
      if (S.custom || S.challenge || S.runChallenge || S.daily) { S.custom = null; S.challenge = null; S.runChallenge = null; S.daily = null; switchRun(); }   // keluar dari mode kustom, pulihkan sesi katalog
      S.epoch++;                       // batalkan pemuatan yang masih berjalan
      document.body.removeAttribute('data-diff');   // lobi tak terikat satu kesulitan
      $('#game').hidden = true;
      if ($('#duel')) $('#duel').hidden = true;
      if ($('#artistGame')) $('#artistGame').hidden = true;
      if ($('#dailyHub')) $('#dailyHub').hidden = true;
      if ($('#miniGame')) $('#miniGame').hidden = true;
      if ($('#partyGame')) {
        $('#partyGame').hidden = true;
        if (typeof window !== 'undefined' && window.TuneUpParty && typeof window.TuneUpParty.onHide === 'function') {
          window.TuneUpParty.onHide();
        }
      }
      if ($('#dhStepModal')) $('#dhStepModal').hidden = true;
      if ($('#streakPopover')) $('#streakPopover').hidden = true;
      dailyHubSongCb = null;
      $('#lobby').hidden = false;
      this.buildControls();
      this.refreshLobby();
      if (!skipRoute) syncRoute('', { title: lobbyTitle(), replace: replaceRoute });
    },

    game() {
      clearAmbientArt();
      const wasInGame = !$('#game').hidden;
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = true;
      $('#game').hidden = false;
      dockVolume('#gameVolSlot');
      const artistMode = S.runChallenge ? !!S.runChallenge.artistId : !!S.custom;
      document.body.dataset.diff = artistMode ? 'custom' : stageDiffKey(S.stage);  // warna mewarnai seluruh halaman
      const gameModeTxt = S.daily ? S.daily.day
        : S.runChallenge ? (S.runChallenge.artistLabel ? 'Friend challenge · ' + S.runChallenge.artistLabel : 'Friend challenge')
        : S.custom ? S.custom.label
        : [
          S.genre === 'all' ? null : formatMulti(S.genre, GENRE_KEYS, genreLabel, 2),
          S.era === 'all' ? null : formatMulti(S.era, ERA_KEYS, eraLabel, 2)
        ].filter(Boolean).join(' · ');
      const byArtistName = S.runChallenge && S.runChallenge.artistId
        ? (S.runChallenge.artistLabel || '')
        : (S.custom && S.custom.kind !== 'spotify' ? (S.custom.label || '') : '');
      setArtistPill($('#gameMode'), gameModeTxt, byArtistName, 'gamemode-avatar');
      $('#gameMode').hidden = !gameModeTxt;
      syncBackButton($('#back'), Boolean(dailyHubSongCb));
      if (S.challenge || S.runChallenge) {
        if (typeof document !== 'undefined') document.title = 'Friend Challenge — TuneUp';
      } else if (S.daily) {
        syncRoute('daily', { title: 'Daily Music Challenge — 3 Random Games (/300) | TuneUp', replace: wasInGame });
      } else if (S.custom && S.custom.kind === 'spotify') {
        const count = stageCount();
        const q = S.custom.presetId
          ? encodeQuery([
              ['preset', S.custom.presetId],
              ['songs', count < S.custom.songs.length ? count : '']
            ])
          : S.custom.spotifyId
          ? encodeQuery([
              ['id', (S.custom.spotifyType === 'album' ? 'album:' : '') + S.custom.spotifyId],
              ['songs', count < S.custom.songs.length ? count : '']
            ])
          : S.custom.sourceUrl
          ? encodeQuery([
              ['playlist', S.custom.sourceUrl],
              ['songs', count < S.custom.songs.length ? count : '']
            ])
          : '';
        syncRoute('spotify', { query: q, title: (S.custom.label || 'Playlist') + ' — TuneUp', replace: wasInGame });
      } else if (S.custom) {
        if (S.custom.quizSlug) {
          syncRoute('quiz/' + S.custom.quizSlug, {
            title: (S.custom.label || 'Custom Artist') + ' Guess the Song Quiz (0.1s Clips) | TuneUp',
            replace: wasInGame
          });
        } else {
          const validId = S.custom.id && (/^[1-9]\d{0,15}$/.test(String(S.custom.id)) || String(S.custom.id).startsWith('local:'));
          const q = validId ? encodeQuery([['id', S.custom.id], ['name', S.custom.label || '']]) : '';
          syncRoute('artist', { query: q, title: (S.custom.label || 'Custom Artist') + ' — TuneUp', replace: wasInGame });
        }
      } else {
        const q = encodeQuery([
          ['genre', S.genre !== 'all' ? S.genre : ''],
          ['era', S.era !== 'all' ? S.era : '']
        ]);
        const modeTitle = $('#gameMode').textContent;
        syncRoute('classic', {
          query: q,
          title: modeTitle ? (modeTitle + ' — Guess the Song Game | TuneUp') : 'Classic Guess the Song Game — 33,700+ Songs (0.1s Clips) | TuneUp',
          replace: wasInGame
        });
      }
      this.steps($('#steps'), true);
      $('#stageNow').innerHTML = S.daily ? (I18N ? tr('oneSong5Tries') : 'One song · <b>5 tries</b>') : S.challenge
        ? 'Friend challenge · Your friend ' + window.TrackChallenge.describe(S.challenge.result)
        : S.runChallenge
        ? (artistMode ? 'Song <b>' + (S.stage + 1) + '</b> of ' + stageCount() : 'Stage <b>' + (S.stage + 1) + '</b> of ' + stageCount() + ' · <b>' + D().label + '</b>') +
          ' · Friend ' + window.TrackChallenge.describe(S.runChallenge.results[S.stage] || 0)
        : S.custom
        ? (I18N ? tr('songOf', { s: S.stage + 1, t: stageCount(), lbl: esc(S.custom.label) }) : ('Song <b>' + (S.stage + 1) + '</b> of ' + stageCount() + ' · <b>' + esc(S.custom.label) + '</b>'))
        : (I18N ? tr('stageOf', { s: S.stage + 1, t: STAGES, lvl: D().label }) : ('Stage <b>' + (S.stage + 1) + '</b> of ' + STAGES + ' · <b>' + D().label + '</b>'));
      this.streak();
    },
    streak() {
      const badge = $('#songStreak');
      if (!badge) return;
      const cur = songStreak().current;
      if (!cur) { badge.hidden = true; badge.textContent = ''; badge.className = 'streak-pill'; return; }
      badge.hidden = false;
      badge.className = 'streak-pill' + (cur >= 3 ? ' hot' : '');
      badge.textContent = '\uD83D\uDD25 ' + cur;
    },

    poolInfo() {
      const p = $('#poolInfo');
      if (!catalogHydrated) { p.textContent = ''; p.hidden = true; return; }
      const total = filtered().length;
      let msg = '', warn = false;
      if (!total) { msg = I18N ? tr('noSongsFilter') : 'No songs match these filters.'; warn = true; }
      else if (total < STAGES * 3) { msg = total === 1 ? (I18N ? tr('oneSongMatch') : '1 song matches.') : (I18N ? tr('nSongsMatch', { n: total }) : (total + ' songs match.')); warn = true; }
      else if (S.genre !== 'all' || S.era !== 'all') { msg = I18N ? tr('nSongsPool', { n: total.toLocaleString('en-US') }) : (total.toLocaleString('en-US') + ' songs'); }
      p.textContent = msg;
      p.hidden = !msg;
      p.classList.toggle('warn', warn);
    },
    // Bar kapsul bersekat gaya Songspot: isian warna penuh sampai batas klip
    // terbuka, sekat tipis di dalam kapsul, tanda segitiga ▲ + durasi tepat
    // di bawah batas aktif, dan sapuan terang + playhead saat diputar.
    bar() {
      const L = ladder(), n = L.length, max = maxLen();
      const unlockedIdx = S.done ? n - 1 : Math.min(S.guesses.length, n - 1);
      const pct = clipStop(unlockedIdx, n) * 100;
      const curLim = S.done ? max : L[unlockedIdx];

      this.fill.style.width = pct + '%';

      const pin = $('#trackLimitPin');
      if (pin) {
        pin.hidden = false;
        pin.style.left = Math.min(97, pct) + '%';
      }
      const tag = $('#trackLimitTag');
      if (tag) {
        tag.textContent = fmt(curLim);
        tag.style.left = Math.max(8, Math.min(92, pct)) + '%';
      }

      this.seams.innerHTML = '';
      for (let i = 0; i < n - 1; i++) {
        const cut = el('i');
        cut.style.left = (clipStop(i, n) * 100) + '%';
        this.seams.appendChild(cut);
      }
    },

    /* --- daftar tebakan --- */
    render() {
      this.steps($('#steps'), true);   // centang/silang tahap ikut segar tiap redraw
      this.bar();
      this.readout(null);

      const L = ladder();
      const last = S.guesses.length >= TRIES - 1;
      const delta = last ? 0 : L[S.guesses.length + 1] - L[S.guesses.length];
      this.skipLabel.textContent = S.done
        ? (I18N ? tr('viewSummary') : 'See result')
        : (last ? (I18N ? tr('giveUp') : 'Give up') : (I18N ? tr('skipPlus', { len: fmt(delta) }) : ('Skip +' + fmt(delta))));
      this.skipBtn.dataset.s = S.done ? 'done' : 'play';
      this.skipBtn.disabled = !S.song || S.loading || S.audioFailed;
      this.q.disabled = S.done || !S.song || S.loading || S.audioFailed;
      this.play.disabled = !S.meta || S.loading || S.audioFailed || playPending;
      $('#coverPlay').disabled = this.play.disabled;

      const skipWord = I18N ? tr('skippedLbl') : 'Skipped';
      const rightArtWord = I18N ? tr('rightArtistLbl') : 'Right artist';
      const gHost = $('#guesses');
      if (gHost) {
        if (!S.guesses.length) {
          gHost.hidden = true;
          gHost.innerHTML = '';
        } else {
          gHost.hidden = false;
          gHost.innerHTML = S.guesses.map((g, i) => {
            const ico = g.t === 'right' ? '✓' : g.t === 'near' ? '≈' : g.t === 'skip' ? '»' : '✕';
            const txt = g.t === 'skip'
              ? skipWord
              : '<b>' + esc(g.title || '') + '</b> <span>· ' + esc(g.artist || '') + '</span>';
            const hint = g.t === 'near' ? '<span class="g-hint">' + esc(rightArtWord) + '</span>' : '';
            const len = fmt(LADDER[Math.min(i, TRIES - 1)]);
            return '<li class="' + g.t + '"><span class="g-ico" aria-hidden="true">' + ico + '</span>' +
              '<span class="g-txt">' + txt + '</span>' +
              '<span class="g-tag">' + hint + '<span>' + len + '</span></span></li>';
          }).join('');
        }
      }

      if ($('#clipMax')) $('#clipMax').textContent = fmt(maxLen());
      const slotsHost = $('#trySlots');
      if (slotsHost) {
        slotsHost.innerHTML = Array.from({ length: TRIES }, (_, i) => {
          const g = S.guesses[i];
          const len = fmt(L[Math.min(i, L.length - 1)]);
          if (g) {
            const ico = g.t === 'right' ? '✓' : g.t === 'near' ? '≈' : g.t === 'skip' ? '»' : '✕';
            const txt = g.t === 'skip'
              ? '<span class="slot-skip">' + esc(skipWord) + '</span>'
              : '<b>' + esc(g.title || '') + '</b> <small>· ' + esc(g.artist || '') + '</small>';
            const hint = g.t === 'near' ? '<span class="slot-pill warn">' + esc(rightArtWord) + '</span>' : '';
            return '<li class="slot ' + g.t + '"><span class="slot-n" aria-hidden="true">' + ico + '</span>' +
              '<span class="slot-txt">' + txt + '</span>' + hint +
              '<span class="slot-len">' + len + '</span></li>';
          }
          if (!S.done && i === S.guesses.length) {
            const hintMsg = S.audioFailed ? (I18N ? tr('clipUnavailable') : 'Clip unavailable — tap Try again')
              : !S.song || S.loading ? (I18N ? tr('loadingClip') : 'Loading clip…')
              : (I18N ? tr('attemptListen', { n: i + 1, len }) : ('Attempt ' + (i + 1) + ' · Listen to ' + len + ' clip'));
            return '<li class="slot active"><span class="slot-n">' + (i + 1) + '</span>' +
              '<span class="slot-txt slot-active-lbl">' + esc(hintMsg) + '</span>' +
              '<span class="slot-len on">' + len + '</span></li>';
          }
          return '<li class="slot locked"><span class="slot-n">' + (i + 1) + '</span>' +
            '<span class="slot-txt"></span>' +
            '<span class="slot-len">' + len + '</span></li>';
        }).join('');
      }
    },

    /* --- dropdown pencarian --- */
    openDD(list) {
      this.list = list; this.sel = -1;
      this.dd.innerHTML = '';
      if (!list.length) {
        const e = el('div', 'dd-empty');
        e.textContent = I18N ? tr('notInCatalogue') : 'Not in the catalogue.';
        this.dd.appendChild(e);
      }
      const frag = typeof document.createDocumentFragment === 'function' ? document.createDocumentFragment() : this.dd;
      const triedLbl = I18N ? tr('triedBadge') : 'Tried';
      list.forEach((s, i) => {
        const tried = S.guesses.some((g) => sameStageGuess(g, s));
        const b = el('button', 'dd-item' + (tried ? ' tried' : ''));
        b.type = 'button';
        b.disabled = tried;
        // Sepuluh baris pertama dimuat biasa -- itu yang langsung terlihat,
        // dan loading="lazy" di situ justru menunda gambar sampai browser
        // menganggap dropdown terlihat. Sisanya baru dimuat saat digulung.
        const malas = i >= 10 ? ' loading="lazy"' : '';
        const spAttr = (!s.art && s.spotifyUrl) ? ' data-sp-art="' + esc(s.slug) + '"' : '';
        b.innerHTML =
          (s.art ? '<img class="dd-art"' + malas + ' src="' + esc(s.art) + '" alt="">'
                 : '<span class="dd-art ph"' + spAttr + ' aria-hidden="true"></span>') +
          '<span class="dd-txt">' + esc(s.title) +
          '<small>' + esc(s.artist) + '</small></span>' +
          (tried ? '<span class="dd-badge">' + esc(triedLbl) + '</span>' : '');
        if (!s.art && !s.artTried && s.spotifyUrl && i < 12) fetchSpotifyTrackArt(s);
        if (!tried) {
          // Di HP jangan pernah memilih saat touchstart: jari baru menempel dan
          // browser belum tahu ini ketukan atau geseran, jadi setiap usaha
          // menggulung daftar malah mengirim tebakan. Diputuskan di touchend,
          // hanya kalau jarinya nyaris tidak bergeser.
          let mulai = null;
          b.addEventListener('touchstart', (e) => {
            const t = e.touches[0];
            mulai = { x: t.clientX, y: t.clientY, ms: Date.now() };
          }, { passive: true });          // passive: biarkan gulungan tetap mulus

          b.addEventListener('touchend', (e) => {
            if (!mulai) return;
            const t = e.changedTouches[0];
            const geser = Math.abs(t.clientX - mulai.x) + Math.abs(t.clientY - mulai.y);
            const lama = Date.now() - mulai.ms;
            mulai = null;
            UI.lastTouch = Date.now();
            if (geser < 12 && lama < 700) { e.preventDefault(); UI.choose(i); }
          }, { passive: false });

          // mousedown dipakai desktop; dilewati kalau baru saja ada sentuhan
          // supaya klik tiruan dari layar sentuh tidak memilih dua kali.
          b.onmousedown = (e) => {
            if (Date.now() - (UI.lastTouch || 0) < 900) return;
            e.preventDefault();
            UI.choose(i);
          };
        }
        frag.appendChild(b);
      });
      if (frag !== this.dd) this.dd.appendChild(frag);
      this.dd.hidden = false;
      this.dd.scrollTop = 0;
      this.q.setAttribute('aria-expanded', 'true');
      if (document.activeElement === this.q) scrollSearchIntoView(this.q);
    },
    closeDD() {
      this.ddInteracting = false;
      this.dd.scrollTop = 0;
      this.dd.hidden = true; this.sel = -1;
      this.q.setAttribute('aria-expanded', 'false');
      if (document.activeElement !== this.q) setSearchingMode(false);
    },
    move(d) {
      if (this.dd.hidden || !this.list.length) return;
      const len = this.list.length;
      for (let step = 1; step <= len; step++) {
        const idx = ((this.sel < 0 ? (d > 0 ? -1 : 0) : this.sel) + d * step + len) % len;
        if (!S.guesses.some((g) => sameStageGuess(g, this.list[idx]))) {
          this.sel = idx;
          break;
        }
        if (step === len) return;
      }
      [].forEach.call(this.dd.children, (c, i) => c.classList.toggle('sel', i === this.sel));
      const n = this.dd.children[this.sel];
      if (n && n.scrollIntoView) n.scrollIntoView({ block: 'nearest' });
    },
    // Memilih dari daftar LANGSUNG mengirim tebakan -- tidak ada tombol terpisah.
    choose(i) {
      const s = this.list[i];
      if (!s || S.guesses.some((g) => sameStageGuess(g, s))) return;
      this.q.value = s.title + ' · ' + s.artist;
      if (isMobileSearchViewport() && this.q && typeof this.q.blur === 'function') this.q.blur();
      this.closeDD();
      submitGuess(s);
    },
    clearInput() {
      this.q.value = '';
      $('#clear').hidden = true;
      this.closeDD();
    },

    /* --- hasil satu tahap --- */
    result() {
      const m = S.meta || {}, sg = S.song || {};
      const n = S.guesses.length;

      $('#resultModal .reveal').className = 'reveal ' + (S.won ? 'win' : 'lose');

      // Label kecil di atas judul: menang -> pujian, kalah -> "it was"
      const verdictKeys = ['verdict1', 'verdict2', 'verdict3', 'verdict4', 'verdict5'];
      const verdictFallback = ['first listen', 'nailed it', 'got there', 'safe', 'last try'];
      $('#verdict').textContent = S.won
        ? (I18N ? tr(verdictKeys[n - 1] || 'verdict5') : verdictFallback[n - 1])
        : (I18N ? tr('verdictItWas') : 'it was');

      // Panjang potongan saat tebakan benar -- ini yang bikin "0.1s" terasa keren,
      // jauh lebih bermakna daripada "tebakan ke-3".
      const badge = $('#badge');
      if (S.won) {
        const at = S.guesses.findIndex((g) => g.t === 'right');
        badge.className = 'badge';
        const lenStr = fmt(LADDER[at]);
        badge.textContent = I18N ? tr('guessedIn', { len: lenStr }) : ('Guessed in ' + lenStr + '!');
      } else {
        badge.className = 'badge lose';
        badge.textContent = I18N ? tr('lostBadge') : 'Lost!';
      }

      const sn = $('#streakNote');
      if (sn) {
        const st = songStreak();
        if (S.won && streakKey() && st.current >= 1) {
          sn.hidden = false;
          const baseStreak = I18N
            ? tr(S.custom ? 'customStreak' : 'songStreak', { n: st.current })
            : (st.current + (S.custom ? ' custom streak' : ' song streak'));
          const tail = lastStreak && lastStreak.isNewBest
            ? (I18N ? tr('newBestTag') : ' · New best!')
            : st.best > st.current
            ? (I18N ? tr('bestTag', { n: st.best }) : (' · Best ' + st.best))
            : '';
          sn.textContent = '\uD83D\uDD25 ' + baseStreak + tail;
        } else {
          sn.hidden = true;
          sn.textContent = '';
        }
      }

      const img = $('#cover');
      img.src = m.art || '';
      img.alt = 'Cover for ' + (m.title || sg.title || '');
      $('#rTitle').textContent = m.title || sg.title || '';
      $('#rArtist').textContent =
        [m.artist || sg.artist, m.album, m.year].filter(Boolean).join(' · ');

      clearAmbientArt();
      const bg = $('#artBg');
      if (m.art) { bg.style.backgroundImage = 'url("' + m.art + '")'; bg.classList.add('on'); }
      else bg.classList.remove('on');

      const link = $('#listen');
      if (m.link) { link.href = m.link; link.hidden = false; } else link.hidden = true;

      $('#next').textContent = S.challenge
        ? (I18N ? tr('playClassic') : 'Play Classic')
        : S.daily
        ? (I18N ? tr('dailyResultBtn') : 'Daily result')
        : S.stage >= stageCount() - 1
        ? (I18N ? tr('seeResultBtn') : 'See result')
        : (I18N ? tr('nextBtn') : 'Next');
      const shareStageBtn = $('#shareStage');
      if (shareStageBtn) shareStageBtn.hidden = !S.challenge;
      const friendResult = S.challenge ? S.challenge.result : S.runChallenge ? (S.runChallenge.results[S.stage] || 0) : null;
      const comparison = $('#challengeComparison');
      comparison.hidden = friendResult === null;
      comparison.textContent = friendResult === null ? ''
        : window.TrackChallenge.compare(friendResult, S.won ? n : 0) +
          ' Your friend ' + window.TrackChallenge.describe(friendResult) +
          '; you ' + window.TrackChallenge.describe(S.won ? n : 0) + '.';

      open($('#resultModal'));
      confetti('#confetti', S.won ? 'win' : 'lose');
    },

    /* --- hasil satu sesi penuh --- */
    runResult() {
      document.body.removeAttribute('data-diff');   // rangkuman lintas kelima kesulitan
      const sc = score(), count = stageCount();
      const artistMode = S.runChallenge ? !!S.runChallenge.artistId : !!S.custom;
      const played = S.stages.filter((x) => x && x.done).length;
      const earlyEnded = !S.daily && !S.runChallenge && !(S.custom && S.custom.kind === 'spotify') && played > 0 && played < count;
      const wonRun = earlyEnded
        ? (sc > 0 && sc >= Math.ceil(played * 0.6))
        : sc >= (S.daily ? 1 : Math.ceil(count * 0.6));
      const v = $('#runVerdict');
      v.className = 'verdict ' + (earlyEnded ? (sc === 0 ? 'lose' : (wonRun ? 'win' : '')) : (wonRun ? 'win' : 'lose'));
      const ratio = count ? sc / count : 0;
      v.textContent = S.daily
        ? (sc ? (I18N ? tr('verdictDailyWon') : 'Daily solved!') : (I18N ? tr('verdictDailyLost') : 'New song tomorrow.'))
        : earlyEnded
        ? (sc === 0 ? (I18N ? tr('verdictZero') : 'Zero. Try again!') : (I18N ? tr('verdictEndedEarly') : 'Ended early'))
        : sc === 0 ? (I18N ? tr('verdictZero') : 'Zero. Try again!')
        : sc === count ? (artistMode ? (I18N ? tr('verdictPerfectSongs') : 'Perfect. Every song!') : (I18N ? tr('verdictPerfectStages') : 'Perfect. Every stage.'))
        : count === STAGES
        ? [
            I18N ? tr('verdictZero') : 'Zero. Try again!',
            I18N ? tr('verdictOne') : 'One down.',
            I18N ? tr('verdictNotBad') : 'Not bad.',
            I18N ? tr('verdictNice') : 'Nice run!',
            I18N ? tr('verdictClose') : 'So close to perfect!',
            I18N ? tr('verdictPerfectStages') : 'Perfect. Every stage.'
          ][Math.min(5, sc)]
        : ratio >= 0.8 ? (I18N ? tr('verdictClose') : 'So close to perfect!')
        : ratio >= 0.6 ? (I18N ? tr('verdictNice') : 'Nice run!')
        : ratio >= 0.3 ? (I18N ? tr('verdictNotBad') : 'Not bad.')
        : (I18N ? tr('verdictToughPlaylist') : 'Tough playlist!');
      $('#runScore').textContent = sc;
      const unitSong = I18N ? tr(count === 1 ? 'scoreUnitSong' : 'scoreUnitSongs') : (count === 1 ? 'song' : 'songs');
      const unitStage = I18N ? tr(count === 1 ? 'scoreUnitStage' : 'scoreUnitStages') : (count === 1 ? 'stage' : 'stages');
      $('#runScoreLabel').textContent = S.daily
        ? ('/1 ' + (I18N ? tr('scoreUnitSong') : 'song'))
        : ('/' + count + ' ' + (artistMode ? unitSong : unitStage));

      const modeKind = S.daily ? 'daily' : artistMode ? 'custom' : 'classic';
      const runSheet = $('#runModal .run-sheet');
      if (runSheet && runSheet.dataset) {
        runSheet.dataset.mode = modeKind;
        runSheet.dataset.won = wonRun ? 'true' : 'false';
      }

      const modeTag = $('#runModeTag');
      if (modeTag) {
        if (modeTag.dataset) modeTag.dataset.mode = modeKind;
        const fcTag = I18N ? tr('friendChallengeTag') : 'Friend Challenge';
        const playedLbl = earlyEnded
          ? (I18N ? tr('playedOf', { p: played, t: count }) : (played + '/' + count + ' played'))
          : '';
        if (S.daily) {
          setArtistPill(modeTag, (I18N ? tr('dailySongHeading') : 'Daily Challenge') + ' · ' + S.daily.day, '', 'run-mode-avatar');
        } else if (S.runChallenge) {
          const runTxt = S.runChallenge.artistId
            ? (fcTag + ' · ' + (S.runChallenge.artistLabel || (I18N ? tr('tabArtistStat') : 'Artist')))
            : (fcTag + ' · ' + count + ' ' + unitStage);
          setArtistPill(modeTag, runTxt, S.runChallenge.artistId ? (S.runChallenge.artistLabel || '') : '', 'run-mode-avatar');
        } else if (S.custom) {
          const customTxt = (I18N ? tr('customTag') : 'Custom') + ' · ' + (S.custom.label || (I18N ? tr('tabArtistStat') : 'Artist')) +
            (playedLbl ? ' · ' + playedLbl : '');
          setArtistPill(modeTag, customTxt, S.custom.kind !== 'spotify' ? (S.custom.label || '') : '', 'run-mode-avatar');
        } else {
          const parts = [];
          if (S.genre !== 'all') parts.push(formatMulti(S.genre, GENRE_KEYS, genreLabel, 2));
          if (S.era !== 'all') parts.push(formatMulti(S.era, ERA_KEYS, eraLabel, 2));
          if (playedLbl) parts.push(playedLbl);
          setArtistPill(modeTag, (I18N ? tr('classicHeading') : 'Classic') + ' · ' + (parts.length ? parts.join(' · ') : (count + ' ' + unitStage)), '', 'run-mode-avatar');
        }
      }

      stopSummaryPreview();
      const stageArtsWin = [], stageArtsAll = [];
      const listEl = $('#runList');
      listEl.innerHTML = Array.from({ length: count }, (_, i) => {
        const k = stageDiffKey(i);
        const r = S.stages[i];
        const lvl = S.daily ? (I18N ? tr('todaysSong') : "Today's song")
          : artistMode ? (I18N ? tr('songNum', { n: i + 1 }) : ('Song ' + (i + 1)))
          : DIFFS[k].label;
        const diff = S.daily ? 'daily' : artistMode ? 'custom' : k;
        if (!r || !r.done) {
          return renderShelfCard({ diff, kosong: true, art: '', lvl, title: I18N ? tr('notPlayed') : 'Not played' });
        }
        const cat = (S.runChallenge && S.runChallenge.songs[i]) || findSong(r.slug);
        const art = (cat && cat.art) || '';
        if (art) {
          if (r.won) stageArtsWin.push(art);
          stageArtsAll.push(art);
        }
        const playKey = 'run:' + i;
        summarySongs.set(playKey, {
          slug: r.slug,
          trackId: r.trackId || (cat && cat.trackId) || null,
          title: r.title,
          artist: r.artist,
          art,
          pre: (cat && cat.pre) || null,
        });
        const at = r.guesses.findIndex((g) => g.t === 'right');
        return renderShelfCard({
          diff,
          won: r.won,
          art,
          lvl,
          playKey,
          badge: r.won ? fmt(LADDER[at]) : 'missed',
          title: r.title,
          artist: r.artist,
        });
      }).join('');
      applyShelfAttrs(listEl, count);
      const fanArts = (S.custom && S.custom.kind === 'spotify' && S.custom.cover)
        ? [S.custom.cover]
        : [...stageArtsWin, ...stageArtsAll];
      renderRunFan($('#runFan'), fanArts);

      $('#againRun').hidden = false;
      const againLbl = ($('#againRun').querySelector && $('#againRun').querySelector('.lbl')) || $('#againRun');
      againLbl.textContent = (S.daily || S.runChallenge)
        ? (I18N ? tr('playClassic') : 'Play Classic')
        : (I18N ? tr('playAgain') : 'Play again');
      $('#dailyResult').hidden = !S.daily;
      if (S.daily) {
        const streak = dailyStreak();
        const rem = window.DailyGame.remaining();
        $('#dailyResult').textContent = I18N
          ? tr('dailyResultStreak', { cur: streak.current, best: streak.best, rem })
          : ('Win streak ' + streak.current + ' · Best ' + streak.best + ' · Next daily in ' + rem);
      }
      const commEl = $('#dailyCommunity');
      if (commEl) {
        if (S.daily && S.daily.day) {
          const st0 = S.stages[0];
          const won0 = !!(st0 && st0.won);
          const at0 = won0 && Array.isArray(st0.guesses) ? st0.guesses.findIndex((g) => g.t === 'right') : -1;
          const tries0 = won0 ? (at0 >= 0 ? at0 + 1 : Math.max(1, (st0.guesses || []).length)) : 0;
          ensureDailyCommunity('song', S.daily.day, commEl, won0, tries0);
        } else {
          commEl.hidden = true;
          commEl.textContent = '';
        }
      }
      const runComp = $('#runChallengeResult');
      if (S.runChallenge) {
        const yourResults = Array.from({ length: count }, (_, i) => {
          const r = S.stages[i];
          if (!r || !r.done || !r.won) return 0;
          const at = r.guesses.findIndex((g) => g.t === 'right');
          return at >= 0 ? Math.min(TRIES, at + 1) : 0;
        });
        runComp.hidden = false;
        runComp.textContent =
          window.TrackChallenge.compareRun(S.runChallenge.results, yourResults) +
          ' Your friend scored ' + window.TrackChallenge.describeRun(S.runChallenge.results) +
          '; you scored ' + window.TrackChallenge.describeRun(yourResults) + '.';
      } else {
        runComp.hidden = true;
        runComp.textContent = '';
      }

      // latar dari sampul playlist (mode Spotify) atau lagu terakhir yang berhasil ditebak
      clearAmbientArt();
      const menang = S.stages.filter((x) => x && x.won);
      const seed = menang.length ? menang[menang.length - 1] : null;
      const art = (S.custom && S.custom.kind === 'spotify' && S.custom.cover)
        || (seed && ((findSong(seed.slug) || {}).art || (S.runChallenge && (S.runChallenge.songs.find((x) => x.slug === seed.slug) || {}).art)));
      const bgr = $('#artBgRun');
      if (art) { bgr.style.backgroundImage = 'url("' + art + '")'; bgr.classList.add('on'); }
      else bgr.classList.remove('on');

      if (dailyHubSongCb && S.daily) {
        const st0 = S.stages[0];
        const won0 = !!(st0 && st0.won);
        const at0 = won0 && Array.isArray(st0.guesses) ? st0.guesses.findIndex((g) => g.t === 'right') : -1;
        const tries0 = won0 ? (at0 >= 0 ? at0 + 1 : Math.max(1, (st0.guesses || []).length)) : 0;
        const Hub = window.TuneUpDailyHub;
        const pts = Hub ? Hub.scoreTries(won0, tries0, TRIES) : (won0 ? 100 : 0);
        const title0 = (st0 && st0.title) || (S.song && S.song.title) || '';
        const sum = won0
          ? (settings.lang === 'es' ? ('Acertado en ' + tries0 + '/5') : ('Solved in ' + tries0 + '/5'))
          : (settings.lang === 'es' ? 'Fallaste' : 'Missed');
        const cbObj = dailyHubSongCb;
        if (cbObj && cbObj.slot) {
          delete songHubRuns[cbObj.slot.seed + (cbObj.slot.isArchive ? ':arch' : '')];
        }
        dailyHubSongCb = null;
        closeAll();
        cbObj.onDone({ score: pts, won: won0, shortSummary: sum, detail: title0 ? (sum + ' · ' + title0) : sum });
        return;
      }

      const runNudge = $('#runDailyNudge');
      if (runNudge) {
        const dailyUI = typeof window !== 'undefined' ? window.TuneUpDailyUI : null;
        const showNudge = Boolean(!S.daily && !S.challenge && !S.runChallenge && dailyUI && typeof dailyUI.isTodayDone === 'function' && !dailyUI.isTodayDone());
        runNudge.hidden = !showNudge;
        if (showNudge) {
          const isEs = settings.lang === 'es';
          if ($('#runDailyNudgeTxt')) $('#runDailyNudgeTxt').textContent = isEs ? 'El Desafío Diario de hoy (3 juegos) está listo' : "Today's Daily Challenge (3 games) is ready";
          if ($('#runDailyNudgeCta')) $('#runDailyNudgeCta').textContent = isEs ? 'Girar Diario →' : 'Spin Daily →';
          runNudge.onclick = () => {
            closeAll();
            stopAudio();
            if (typeof stopSummaryPreview === 'function') stopSummaryPreview();
            dailyUI.showDailyHub();
          };
        }
      }
      open($('#runModal'));
      if (!earlyEnded) confetti('#runConfetti', wonRun ? 'win' : 'lose');
    },

    // Begitu tebakan benar, langsung putar lagunya. Dipanggil dari dalam
    // penanganan klik tombol Tebak, jadi masih dalam jendela "user activation"
    // dan tidak diblokir kebijakan autoplay browser.
    autoplay() {
      if (!settings.autoplay || !S.meta || playing) return;
      playClip();
    },

    stats(tab = statsTab) {
      statsTab = (tab === 'daily' || tab === 'duel' || tab === 'artist' || tab === 'mini' || tab === 'badges') ? tab : 'overall';
      const tabs = $('#statsTabs');
      if (tabs && typeof tabs.querySelectorAll === 'function') {
        tabs.querySelectorAll('[data-tab]').forEach((b) => {
          const on = b.dataset.tab === statsTab;
          b.setAttribute('aria-selected', String(on));
          b.setAttribute('aria-pressed', String(on));
        });
      }
      const dh = $('#distHeading');
      const rt = $('#reset');
      const sg = $('#statgrid');
      const ds = $('#dist');
      const bg = $('#badgeGrid');
      const isBadges = statsTab === 'badges';
      if (sg) sg.hidden = isBadges;
      if (dh) dh.hidden = isBadges;
      if (ds) ds.hidden = isBadges;
      if (bg) bg.hidden = !isBadges;

      if (isBadges) {
        syncBadges(false);
        const sum = window.TuneUpBadges ? window.TuneUpBadges.summary(localStorage) : { unlocked: 0, total: 0, items: [] };
        $('#statScope').textContent = I18N
          ? tr('badgesScope', { u: sum.unlocked, t: sum.total })
          : (sum.unlocked + ' of ' + sum.total + ' unlocked · saved on this device');
        if (bg) {
          bg.innerHTML = sum.items.map((item) => {
            const bName = I18N ? tr('badge_' + item.id + '_name') : item.name;
            const bDesc = I18N ? tr('badge_' + item.id + '_desc') : item.desc;
            return '<div class="badge-card' + (item.earned ? ' is-earned' : '') + '" data-theme="' + esc(item.theme) + '">' +
              '<span class="badge-ico">' + (BADGE_SVG[item.icon] || BADGE_SVG.spark) + '</span>' +
              '<div class="badge-copy"><b>' + esc(bName) + '</b><small>' + esc(bDesc) + '</small></div>' +
            '</div>';
          }).join('');
        }
        if (rt) rt.hidden = true;
      } else if (statsTab === 'daily') {
        const hub = dailyHubStats();
        const d = dailyStats();
        if (hub.played > 0 || d.played === 0) {
          $('#statScope').textContent = I18N ? tr('statScopeDailyHub') : 'Daily Challenge · 3-game /300';
          $('#statgrid').innerHTML =
            cell(hub.played, I18N ? tr('statPlayed') : 'played') +
            cell(hub.avg, I18N ? tr('statAvg300') : 'avg /300') +
            cell(hub.current, I18N ? tr('statStreak') : 'streak') +
            cell(hub.bestScore, I18N ? tr('statBest300') : 'best /300');
          if (dh) dh.textContent = I18N ? tr('dailyHubSpread') : 'Score spread (/300)';
          const labels = ['0–99', '100–179', '180–239', '240–279', '280–300'];
          const top = Math.max.apply(null, hub.bands.concat([1]));
          const barsHtml = hub.bands.map((c, i) =>
            '<div class="row"><span class="n wide dh-band">' + labels[i] + '</span>' +
            '<div class="bar' + (c && c === top ? ' hot' : '') + '" style="width:' +
            Math.max(8, c / top * 100) + '%">' + c + '</div></div>').join('');
          const recentHtml = hub.recent.length
            ? '<div class="dh-stat-recent">' + hub.recent.map((r) =>
                '<span class="dh-stat-chip"><b>' + esc(r.day.slice(5)) + '</b> ' + r.score + '/300</span>'
              ).join('') + '</div>'
            : '';
          $('#dist').innerHTML = barsHtml + recentHtml;
        } else {
          $('#statScope').textContent = I18N ? tr('statScopeDaily') : 'Daily Challenge · all saved days';
          $('#statgrid').innerHTML =
            cell(d.played, I18N ? tr('statPlayed') : 'played') + cell(d.won, I18N ? tr('statWins') : 'wins') +
            cell(d.current, I18N ? tr('statStreak') : 'streak') + cell(d.best, I18N ? tr('statBest') : 'best');
          if (dh) dh.textContent = I18N ? tr('attemptSpread') : 'Attempt spread';
          const labels = ['0.1s', '0.5s', '2s', '8s', '15s', 'Miss'];
          const top = Math.max.apply(null, d.dist.concat([1]));
          $('#dist').innerHTML = d.dist.map((c, i) =>
            '<div class="row"><span class="n wide">' + labels[i] + '</span>' +
            '<div class="bar' + (c && c === top ? ' hot' : '') + '" style="width:' +
            Math.max(8, c / top * 100) + '%">' + c + '</div></div>').join('');
        }
        if (rt) rt.hidden = true;
      } else if (statsTab === 'duel') {
        const d = duelStats();
        $('#statScope').textContent = I18N ? tr('statScopeDuel') : 'Music Duel · Spotify Streams & Release Year';
        $('#statgrid').innerHTML =
          cell(d.streamsBest, I18N ? tr('statStreamsBest') : 'streams best') + cell(d.yearBest, I18N ? tr('statYearBest') : 'year best') +
          cell(d.best, I18N ? tr('statBestStreak') : 'best streak') + cell(d.runs, I18N ? tr('statDuels') : 'duels');
        if (dh) dh.textContent = I18N ? tr('deckComparison') : 'Deck comparison';
        const peak = Math.max(d.streamsBest, d.yearBest);
        const top = Math.max(peak, 1);
        const rows = [
          { label: 'Streams', val: d.streamsBest },
          { label: settings.lang === 'es' ? 'Año' : 'Year', val: d.yearBest }
        ];
        $('#dist').innerHTML = rows.map((r) =>
          '<div class="row"><span class="n wide duel">' + r.label + '</span>' +
          '<div class="bar' + (r.val && r.val === peak ? ' hot' : '') + '" style="width:' +
          Math.max(8, r.val / top * 100) + '%">' + r.val + '</div></div>').join('');
        if (rt) rt.hidden = true;
      } else if (statsTab === 'mini') {
        const raw = LS.get('tl:mg:stats', {}) || {};
        const games = (raw && raw.games && typeof raw.games === 'object') ? raw.games : {};
        const factBest = Math.max(0, Number(LS.get('tl:fact:best', 0)) || 0);
        const defs = [
          { id: 'cover', name: 'Cover Pixel', color: '#38bdf8' },
          { id: 'mv', name: 'MV Frame', color: '#25e07d' },
          { id: 'hair', name: 'Hair Peek', color: '#c084fc' },
          { id: 'fact', name: settings.lang === 'es' ? 'Dato o Mito' : 'Fact or Cap', color: '#f5b13d' },
          { id: 'lyric', name: settings.lang === 'es' ? 'Adivina la Letra' : 'Lyric Guess', color: '#a855f7' },
          { id: 'finish', name: settings.lang === 'es' ? 'Completa la Letra' : 'Finish the Lyric', color: '#f45b9a' }
        ];
        let totPlayed = 0, totWon = 0, topStreak = 0;
        defs.forEach((d) => {
          const g = games[d.id] || {};
          totPlayed += Number(g.played) || 0;
          totWon += Number(g.won) || 0;
          const b = d.id === 'fact' ? Math.max(Number(g.best) || 0, factBest) : (Number(g.best) || 0);
          if (b > topStreak) topStreak = b;
        });
        const winPct = totPlayed ? Math.round((totWon / totPlayed) * 100) + '%' : '0%';
        const hubDays = dailyHubStats().played;
        const baseScope = I18N ? tr('statScopeMini') : '6 free-play & Daily Hub mini-games';
        $('#statScope').textContent = hubDays > 0
          ? baseScope + ' · ' + hubDays + (settings.lang === 'es' ? (hubDays === 1 ? ' Diario completado' : ' Diarios completados') : (hubDays === 1 ? ' Daily completed' : ' Dailies completed'))
          : baseScope;
        $('#statgrid').innerHTML =
          cell(totPlayed, I18N ? tr('statPlayed') : 'played') +
          cell(totWon, I18N ? tr('statWins') : 'wins') +
          cell(winPct, I18N ? tr('statWinRate') : 'win rate') +
          cell(topStreak, I18N ? tr('statBestStreak') : 'best streak');
        if (dh) dh.textContent = I18N ? tr('miniBreakdown') : 'Per-game breakdown';
        $('#dist').innerHTML = '<div class="mg-stat-list">' + defs.map((d) => {
          const g = games[d.id] || {};
          const pl = Number(g.played) || 0;
          const wn = Number(g.won) || 0;
          const pct = pl ? Math.round((wn / pl) * 100) : 0;
          const bestVal = d.id === 'fact' ? Math.max(Number(g.best) || 0, factBest) : (Number(g.best) || 0);
          const metaTxt = d.id === 'fact'
            ? (settings.lang === 'es' ? `${pl} jugadas · Récord ${bestVal}` : `${pl} played · Best ${bestVal}`)
            : (settings.lang === 'es' ? `${wn}/${pl} ganadas · Racha ${bestVal}` : `${wn}/${pl} won · Best ${bestVal}`);
          return '<div class="mg-stat-row" style="--mc:' + d.color + '">' +
            '<div class="mg-stat-head"><b>' + esc(d.name) + '</b><span>' + esc(metaTxt) + '</span></div>' +
            '<div class="mg-stat-track"><div class="mg-stat-fill" style="width:' + (pl ? Math.max(8, pct) : 0) + '%"></div></div>' +
          '</div>';
        }).join('') + '</div>';
        if (rt) rt.hidden = true;
      } else if (statsTab === 'artist') {
        const d = artistStats();
        const baseScope = I18N ? tr('statScopeArtist') : 'Artist Detective · Top 530 roster';
        $('#statScope').textContent = d.dailyStreak > 0
          ? (baseScope + ' · ' + (I18N ? tr('agDailyStreakPill', { n: d.dailyStreak }) : ('Daily streak ' + d.dailyStreak)))
          : baseScope;
        $('#statgrid').innerHTML =
          cell(d.played, I18N ? tr('statPlayed') : 'played') + cell(d.won, I18N ? tr('statSolved') : 'solved') +
          cell(d.current, I18N ? tr('statStreak') : 'streak') + cell(d.best, I18N ? tr('statBest') : 'best');
        if (dh) dh.textContent = I18N ? tr('guessesToSolve') : 'Guesses to solve';
        const buckets = [
          { label: '1–2', val: d.dist[0] + d.dist[1] },
          { label: '3–4', val: d.dist[2] + d.dist[3] },
          { label: '5–6', val: d.dist[4] + d.dist[5] },
          { label: '7–8', val: d.dist[6] + d.dist[7] },
          { label: '9–10', val: d.dist[8] + d.dist[9] },
          { label: 'Miss', val: d.dist[10] }
        ];
        const peak = Math.max.apply(null, buckets.map((b) => b.val));
        const top = Math.max(peak, 1);
        $('#dist').innerHTML = buckets.map((b) =>
          '<div class="row"><span class="n wide">' + b.label + '</span>' +
          '<div class="bar' + (b.val && b.val === peak ? ' hot' : '') + '" style="width:' +
          Math.max(8, b.val / top * 100) + '%">' + b.val + '</div></div>').join('');
        if (rt) rt.hidden = true;
      } else {
        const st = allClassicStats();
        const bestStreak = songStreak('classic').best;
        const allLbl = I18N ? tr('statScopeAllClassic') : 'All Classic filters';
        $('#statScope').textContent = [(st.filtersUsed ? allLbl + ' · ' + st.filtersUsed + (st.filtersUsed === 1 ? ' preset' : ' presets') : allLbl),
          bestStreak ? (settings.lang === 'es' ? 'Mejor racha de canciones ' : 'Best song streak ') + bestStreak : ''].filter(Boolean).join(' · ');
        const avg = st.runs ? (st.total / st.runs).toFixed(1) : '0';
        $('#statgrid').innerHTML =
          cell(st.runs, I18N ? tr('statRuns') : 'runs') + cell(avg, I18N ? tr('statAvg') : 'average') +
          cell(st.best, I18N ? tr('statBest') : 'best') + cell(st.perfect || 0, I18N ? tr('statPerfect') : 'perfect');
        if (dh) dh.textContent = I18N ? tr('scoreSpread') : 'Score spread';
        const top = Math.max.apply(null, st.dist.concat([1]));
        $('#dist').innerHTML = st.dist.map((c, i) =>
          '<div class="row"><span class="n">' + i + '</span>' +
          '<div class="bar' + (c && c === top ? ' hot' : '') + '" style="width:' +
          Math.max(8, c / top * 100) + '%">' + c + '</div></div>').join('');
        if (rt) rt.hidden = true;
      }
      open($('#statsModal'));
    }
  };

  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const cell = (v, l) => '<div><b>' + v + '</b><small>' + l + '</small></div>';

  // Untuk dibagikan ke teman -- di sini emoji memang tepat, karena
  // itu satu-satunya cara mewarnai teks di WhatsApp/X.
  function squares(gs) {
    let s = '';
    for (let i = 0; i < TRIES; i++) {
      const g = gs[i];
      s += !g ? '⬜' : g.t === 'right' ? '🟩' : g.t === 'skip' ? '⬛' : g.t === 'near' ? '🟨' : '🟥';
    }
    return s;
  }

  function runSubtitle() {
    if (S.runChallenge) {
      return S.runChallenge.artistLabel ? 'Friend challenge · ' + S.runChallenge.artistLabel : 'Friend challenge';
    }
    if (S.custom) return S.custom.label;
    const tags = [
      S.genre === 'all' ? null : formatMulti(S.genre, GENRE_KEYS, genreLabel, 2),
      S.era === 'all' ? null : formatMulti(S.era, ERA_KEYS, eraLabel, 2)
    ].filter(Boolean);
    return tags.length ? tags.join(' · ') : 'All songs';
  }

  function shareText() {
    if (S.daily) return 'TuneUp · Daily Challenge · ' + S.daily.day + '\n' +
      (S.stages[0] && S.stages[0].won ? 'Guessed in ' + fmt(LADDER[S.stages[0].guesses.findIndex((g) => g.t === 'right')]) : 'Missed') + '\n' + squares((S.stages[0] || {}).guesses || []) +
      '\nWin streak: ' + dailyStreak().current + '\n' + siteUrl() + '#daily';
    const count = stageCount();
    const artistMode = S.runChallenge ? !!S.runChallenge.artistId : !!S.custom;

    let lines;
    if (count > 10) {
      const cells = Array.from({ length: count }, (_, i) => {
        const r = S.stages[i];
        return (!r || !r.done) ? '⬜' : (r.won ? '🟩' : '🟥');
      });
      lines = [];
      for (let i = 0; i < cells.length; i += 10) lines.push(cells.slice(i, i + 10).join(''));
    } else {
      lines = Array.from({ length: count }, (_, i) => {
        const k = stageDiffKey(i);
        const name = artistMode ? ('Song ' + (i + 1)) : DIFFS[k].label;
        const r = S.stages[i];
        if (!r || !r.done) return '⬜ ' + name;
        const at = r.guesses.findIndex((g) => g.t === 'right');
        return (r.won ? '🟩 ' : '🟥 ') + name + (r.won ? ' ' + fmt(LADDER[at]) : '');
      });
    }

    const ids = [], results = [];
    for (let i = 0; i < count; i++) {
      const r = S.stages[i];
      const cs = S.runChallenge && S.runChallenge.songs[i];
      const tid = (r && r.trackId) || (cs && (cs.trackId || (cs.pre && cs.pre.trackId))) ||
        (i === S.stage && ((S.meta && S.meta.trackId) || (S.song && S.song.trackId))) ||
        (r && r.slug && (findSong(r.slug) || {}).trackId) || null;
      if (tid == null || !/^[1-9]\d{0,15}$/.test(String(tid))) continue;
      ids.push(String(tid));
      const at = r && r.done && r.won ? r.guesses.findIndex((g) => g.t === 'right') : -1;
      results.push(at >= 0 ? Math.min(TRIES, at + 1) : 0);
    }
    const artistId = S.runChallenge ? S.runChallenge.artistId
      : (S.custom && /^[1-9]\d{0,15}$/.test(String(S.custom.id)) ? String(S.custom.id) : null);
    let url = siteUrl();
    if (S.custom && S.custom.kind === 'spotify' && S.custom.spotifyId) {
      url = url + '?spotify=' + encodeURIComponent((S.custom.spotifyType === 'album' ? 'album:' : '') + S.custom.spotifyId) +
        (count < S.custom.songs.length ? '&songs=' + count : '');
    } else if (ids.length && window.TrackChallenge && typeof window.TrackChallenge.createRun === 'function') {
      url = window.TrackChallenge.createRun(url, ids, results, artistId);
    }

    return 'TuneUp · ' + runSubtitle() + ' · ' + score() + '/' + count +
           '\n' + lines.join('\n') + '\n' + url;
  }

  function challengeUrlForRun() {
    if (S.daily) {
      const st0 = S.stages[0];
      const at = st0 && st0.won && Array.isArray(st0.guesses) ? st0.guesses.findIndex((g) => g.t === 'right') : -1;
      const tries = at >= 0 ? Math.min(TRIES, at + 1) : 0;
      return siteUrl() + '#daily=' + S.daily.day + '.' + tries;
    }
    const count = stageCount();
    if (S.custom && S.custom.kind === 'spotify' && S.custom.spotifyId) {
      return siteUrl() + '?spotify=' + encodeURIComponent((S.custom.spotifyType === 'album' ? 'album:' : '') + S.custom.spotifyId) +
        (count < S.custom.songs.length ? '&songs=' + count : '') +
        '&chal=' + score() + '.' + count;
    }
    const ids = [], results = [];
    for (let i = 0; i < count; i++) {
      const r = S.stages[i];
      const cs = S.runChallenge && S.runChallenge.songs[i];
      const tid = (r && r.trackId) || (cs && (cs.trackId || (cs.pre && cs.pre.trackId))) ||
        (i === S.stage && ((S.meta && S.meta.trackId) || (S.song && S.song.trackId))) ||
        (r && r.slug && (findSong(r.slug) || {}).trackId) || null;
      if (tid == null || !/^[1-9]\d{0,15}$/.test(String(tid))) continue;
      ids.push(String(tid));
      const at = r && r.done && r.won ? r.guesses.findIndex((g) => g.t === 'right') : -1;
      results.push(at >= 0 ? Math.min(TRIES, at + 1) : 0);
    }
    const artistId = S.runChallenge ? S.runChallenge.artistId
      : (S.custom && /^[1-9]\d{0,15}$/.test(String(S.custom.id)) ? String(S.custom.id) : null);
    if (ids.length && window.TrackChallenge && typeof window.TrackChallenge.createRun === 'function') {
      return window.TrackChallenge.createRun(siteUrl(), ids, results, artistId);
    }
    return siteUrl();
  }

  // Alamat situs mengikuti domain tempat game dibuka (github.io, pages.dev,
  // domain sendiri -- apa pun), jadi tautan tantangan tak pernah usang.
  const ROUTE_SLUGS = new Set([
    'daily', 'classic', 'artist', 'spotify', 'duel', 'artist-detective', 'detective', 'es',
    'cover-pixel', 'mv-frame', 'mv-spot', 'album-color', 'hair-peek', 'hairspot', 'fact-or-cap', 'lyric-guess', 'finish-the-lyric', 'party'
  ]);
  const DEFAULT_TITLE = 'TuneUp — Free Guess the Song Game, Spotify Playlist Quiz & Music Duel';
  const DEFAULT_TITLE_ES = 'TuneUp — Juego Gratis de Adivinar Canciones (Spotify, Diario y Duelo)';
  const lobbyTitle = () => (settings.lang === 'es' ? DEFAULT_TITLE_ES : DEFAULT_TITLE);
  const locObj = () => (typeof location !== 'undefined' && location) || null;
  const ROOT_PATH = (() => {
    const loc = locObj();
    const raw = String((loc && loc.pathname) || '/');
    if (!raw || raw === '/') return '/';
    const parts = raw.split('/').filter(Boolean);
    if (parts.length >= 2 && parts[parts.length - 2].toLowerCase() === 'quiz') {
      parts.pop();
      parts.pop();
      return parts.length ? '/' + parts.join('/') + '/' : '/';
    }
    if (parts.length && ROUTE_SLUGS.has(parts[parts.length - 1].toLowerCase())) {
      parts.pop();
      return parts.length ? '/' + parts.join('/') + '/' : '/';
    }
    if (raw.endsWith('/')) return raw;
    if (/\.[a-z0-9]{2,5}$/i.test(parts[parts.length - 1] || '')) return raw;
    return raw + '/';
  })();
  const CAN_PUSH_PATH = !/\.html?$/i.test(ROOT_PATH) && /^https?:\/\//i.test(String((locObj() && locObj().origin) || ''));
  let routingFromPop = false;

  function currentQuizSlug() {
    const loc = locObj();
    const raw = String((loc && loc.pathname) || '/');
    const parts = raw.split('/').filter(Boolean);
    if (parts.length >= 2 && parts[parts.length - 2].toLowerCase() === 'quiz') {
      return parts[parts.length - 1].toLowerCase().replace(/\.html?$/i, '');
    }
    return '';
  }

  function resolveQuizArtist(quizSlug) {
    const clean = String(quizSlug || '').trim().toLowerCase();
    if (!clean) return null;
    if (typeof window !== 'undefined' && window.__TUNEUP_ARTIST_QUIZ__ && window.__TUNEUP_ARTIST_QUIZ__.slug === clean) {
      return window.__TUNEUP_ARTIST_QUIZ__;
    }
    if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
      const link = document.querySelector('[data-artist-quiz="' + clean.replace(/"/g, '') + '"]');
      if (link && link.dataset && link.dataset.artistName) {
        return { slug: clean, id: link.dataset.artistId || ('local:' + link.dataset.artistName), name: link.dataset.artistName };
      }
    }
    const slugOf = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '').replace(/&/g, 'and').replace(/['’ʼ`´.!?,]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
    const popHit = POPULAR_ARTISTS.find((a) => slugOf(a.name) === clean);
    if (popHit) return { slug: clean, id: popHit.id, name: popHit.name };
    const pretty = clean.split('-').filter(Boolean).map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
    return pretty ? { slug: clean, id: 'local:' + pretty, name: pretty } : null;
  }

  function currentRouteSlug() {
    const loc = locObj();
    const raw = String((loc && loc.pathname) || '/');
    const parts = raw.split('/').filter(Boolean);
    const last = (parts[parts.length - 1] || '').toLowerCase();
    return ROUTE_SLUGS.has(last) ? last : '';
  }

  function syncRoute(slug, { query = '', hash = '', title = DEFAULT_TITLE, replace = false } = {}) {
    if (typeof document !== 'undefined') document.title = title || DEFAULT_TITLE;
    if (typeof history === 'undefined' || !history || typeof history.replaceState !== 'function') return;
    const loc = locObj();
    const nextPath = CAN_PUSH_PATH ? (ROOT_PATH + (slug || '')) : ((loc && loc.pathname) || '/');
    const nextSearch = query ? (query.startsWith('?') ? query : '?' + query) : '';
    const nextHash = hash ? (hash.startsWith('#') ? hash : '#' + hash) : '';
    const target = nextPath + nextSearch + nextHash;
    const current = ((loc && loc.pathname) || '/') + ((loc && loc.search) || '') + ((loc && loc.hash) || '');
    if (target === current) return;
    try {
      if (!replace && !routingFromPop && typeof history.pushState === 'function') {
        history.pushState({ tuneupRoute: slug || 'lobby' }, '', target);
      } else {
        history.replaceState({ tuneupRoute: slug || 'lobby' }, '', target);
      }
    } catch (e) {}
  }

  function encodeQuery(pairs) {
    return pairs.filter((p) => p[1] !== '' && p[1] != null)
      .map((p) => encodeURIComponent(p[0]) + '=' + encodeURIComponent(String(p[1])))
      .join('&');
  }

  function siteUrl() { return ((locObj() && locObj().origin) || '') + ROOT_PATH; }

  // tantangan satu lagu -- sengaja tidak menyebut judulnya
  function shareStage() {
    const at = S.guesses.findIndex((g) => g.t === 'right');
    const hasil = S.won ? 'I got it in ' + fmt(LADDER[at]) : 'I lost this one';
    const link = (S.meta && S.meta.trackId && window.TrackChallenge)
      ? window.TrackChallenge.create(siteUrl(), S.meta.trackId, S.won ? at + 1 : 0)
      : (S.custom && S.custom.kind === 'spotify' && S.custom.spotifyId)
      ? siteUrl() + '?spotify=' + encodeURIComponent((S.custom.spotifyType === 'album' ? 'album:' : '') + S.custom.spotifyId)
      : (S.custom && S.custom.kind === 'spotify')
      ? siteUrl()
      : (() => { throw new Error('No shareable track id'); })();
    return 'TuneUp · ' + (S.custom ? S.custom.label : D().label) + '\n' +
           squares(S.guesses) + '  ' + hasil + '\n' +
           'Beat me: ' + link;
  }

  function pushRecent(sl) {
    if (!sl) return;
    const r = LS.get('tl:recent', []);
    r.unshift(sl);
    LS.set('tl:recent', r.slice(0, 40));
  }

  /* ================= confetti ================= */

  // Hujan kertas di layar hasil. Canvas polos, tanpa pustaka luar.
  // Hanya tampil saat menang; saat kalah layar hasil tampil bersih tanpa perayaan.
  let confettiStop = null;
  function confetti(sel, mode) {
    if (confettiStop) { confettiStop(); confettiStop = null; }
    if (mode === 'lose' || (typeof settings !== 'undefined' && !settings.anim)) return;
    const cv = $(sel);
    if (!cv || typeof cv.getContext !== 'function') return;
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    if (typeof playSfx === 'function') playSfx('popper');
    // Keep the raster workload bounded on large/high-DPI screens & mobile phones.
    // CSS still fills the viewport; positions and velocities share the same scale.
    const isMob = innerWidth <= 640;
    const maxBudget = isMob ? 520000 : 1200000;
    const dpr = Math.min(window.devicePixelRatio || 1, isMob ? 1.25 : 2,
      Math.sqrt(maxBudget / Math.max(1, innerWidth * innerHeight)));
    const W = cv.width = Math.max(1, Math.floor(innerWidth * dpr));
    const H = cv.height = Math.max(1, Math.floor(innerHeight * dpr));
    const cols = ['#25e07d', '#ffbe0b', '#ff3b6b', '#00d4ff', '#a855f7', '#ff6b35', '#ff66c4', '#fde047', '#ffffff'];
    const bits = [];
    const hasSetTransform = typeof ctx.setTransform === 'function';
    const count = isMob ? 72 : 120;

    for (let i = 0; i < count; i++) {
      const cannon = i % 3; // 0: left popper, 1: right popper, 2: center fountain
      const kind = i % 4;   // 0,1: streamer ribbon, 2: square confetti, 3: crisp glint
      const spread = (Math.random() + Math.random() - 1); // bell-curve spread [-1..1]
      const angle = cannon === 0
        ? (-1.02 + spread * 0.44)      // ~ -58 deg (up-right)
        : cannon === 1
        ? (-Math.PI + 1.02 + spread * 0.44) // ~ -122 deg (up-left)
        : (-Math.PI / 2 + spread * 0.66);   // ~ -90 deg (up-center)
      const speed = (cannon === 2 ? (12 + Math.random() * 14) : (14 + Math.random() * 16)) * dpr;
      const x = cannon === 0
        ? W * (0.12 + Math.random() * 0.12)
        : cannon === 1
        ? W * (0.76 + Math.random() * 0.12)
        : W * (0.42 + Math.random() * 0.16);
      const y = H * (cannon === 2 ? 0.50 : 0.64);
      const isRibbon = kind <= 1;
      const isGlint = kind === 3;
      const life = 135 + Math.random() * 75;
      bits.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        w: (isRibbon ? (3.6 + Math.random() * 2.6) : isGlint ? (3 + Math.random() * 2) : (5.5 + Math.random() * 3.5)) * dpr,
        h: (isRibbon ? (11 + Math.random() * 7) : isGlint ? (3 + Math.random() * 2) : (5.5 + Math.random() * 3.5)) * dpr,
        rot: Math.random() * Math.PI * 2,
        vr: (Math.random() - 0.5) * 0.16,
        flip: Math.random() * Math.PI * 2,
        vflip: 0.08 + Math.random() * 0.12,
        wobble: Math.random() * Math.PI * 2,
        vwobble: 0.045 + Math.random() * 0.05,
        wobbleAmp: (0.7 + Math.random() * 1.15) * dpr,
        vyMax: (2.6 + Math.random() * 1.9) * dpr,
        age: 0,
        life,
        col: cols[i % cols.length]
      });
    }
    const grav = 0.21;

    let rafc = 0, prev = performance.now();
    confettiStop = () => {
      cancelAnimationFrame(rafc);
      if (hasSetTransform) ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
    };
    (function frame(now) {
      if (document.hidden) { confettiStop(); return; }
      const dt = Math.max(0, Math.min((now - prev) / 16.67, 1.5));
      prev = now;
      if (hasSetTransform) ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha = 1;
      ctx.clearRect(0, 0, W, H);
      const gravStep = grav * dpr * dt;
      const fastDrag = Math.pow(0.938, dt);
      const cruiseDrag = Math.pow(0.985, dt);
      const riseDrag = Math.pow(0.955, dt);
      const bottomLimit = H + 48 * dpr;
      let alive = 0;
      for (let i = 0; i < bits.length; i++) {
        const b = bits[i];
        b.age += dt;
        const p = b.age / b.life;
        if (p >= 1 || b.y >= bottomLimit) continue;
        // Aerodynamic drag: explosive pop quickly slows into silky paper float
        const dragX = b.age < 24 ? fastDrag : cruiseDrag;
        b.vx *= dragX;
        if (b.vy < 0) b.vy *= riseDrag;
        b.vy = Math.min(b.vyMax, b.vy + gravStep);
        b.flip += b.vflip * dt;
        b.wobble += b.vwobble * dt;
        const flutter = Math.sin(b.wobble) * b.wobbleAmp;
        const lift = Math.cos(b.flip) * 0.18 * dpr;
        b.x += (b.vx + flutter) * dt;
        b.y += (b.vy - (b.vy > 0 ? Math.abs(lift) : 0)) * dt;
        b.rot += (b.vr + Math.cos(b.wobble) * 0.03) * dt;
        alive++;
        const alpha = p > 0.65 ? Math.max(0, (1 - p) / 0.35) : 1;
        const smoothAlpha = alpha * alpha * (3 - 2 * alpha); // smoothstep fade-out
        const scaleX = 0.22 + 0.78 * Math.abs(Math.cos(b.flip));
        const fw = b.w * scaleX;
        ctx.globalAlpha = smoothAlpha;
        ctx.fillStyle = b.col;
        if (hasSetTransform) {
          const c = Math.cos(b.rot), s = Math.sin(b.rot);
          ctx.setTransform(c, s, -s, c, b.x, b.y);
          ctx.fillRect(-fw / 2, -b.h / 2, fw, b.h);
        } else {
          ctx.save();
          ctx.translate(b.x, b.y);
          ctx.rotate(b.rot);
          ctx.fillRect(-fw / 2, -b.h / 2, fw, b.h);
          ctx.restore();
        }
      }
      if (alive) rafc = requestAnimationFrame(frame);
      else {
        if (hasSetTransform) ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalAlpha = 1;
        ctx.clearRect(0, 0, W, H);
      }
    })(prev);
  }

  /* ================= modal & toast ================= */

  function restoreActiveVolSlot() {
    if ($('#duel') && !$('#duel').hidden) dockVolume('#duelVolSlot');
    else if ($('#artistGame') && !$('#artistGame').hidden) dockVolume('#agVolSlot');
    else if ($('#miniGame') && !$('#miniGame').hidden && $('#mgVolSlot')) dockVolume('#mgVolSlot');
    else dockVolume('#gameVolSlot');
  }
  function open(m) {
    if (!m) return;
    setSearchingMode(false);
    if (m.id === 'resultModal') dockVolume('#resultVolSlot');
    else if (m.id === 'runModal') dockVolume('#runVolSlot');
    else if (m.id === 'duelModal') dockVolume('#duelModalVolSlot');
    m.hidden = false;
    m.scrollTop = 0;
    const sh = typeof m.querySelector === 'function' ? m.querySelector('.sheet') : null;
    if (sh) sh.scrollTop = 0;
    const rl = typeof m.querySelector === 'function' ? m.querySelector('.runlist') : null;
    if (rl) rl.scrollTop = 0;
  }
  function closeAll() {
    setSearchingMode(false);
    closeFilterMenus();
    if (typeof stopSummaryPreview === 'function') stopSummaryPreview();
    if (confettiStop) { confettiStop(); confettiStop = null; }
    [].forEach.call(document.querySelectorAll('.modal'), (m) => m.hidden = true);
    restoreActiveVolSlot();
  }

  function dismissModal() {
    const completedDaily = S.daily && S.runDone && !$('#runModal').hidden;
    const completedRun = S.runDone && $('#runModal') && !$('#runModal').hidden && $('#game') && !$('#game').hidden;
    const finishedDuel = $('#duelModal') && !$('#duelModal').hidden && $('#duel') && !$('#duel').hidden && duelEnded();
    closeAll();
    if (completedDaily || completedRun || finishedDuel) UI.lobby();
  }

  document.addEventListener('click', (e) => {
    const summaryLi = e.target && typeof e.target.closest === 'function'
      ? e.target.closest('.runlist.run-shelf li.has-preview')
      : null;
    if (summaryLi) {
      const pb = summaryLi.querySelector('.run-playbtn');
      if (pb && pb.dataset && pb.dataset.sKey) toggleSummaryPreview(pb.dataset.sKey);
      return;
    }
    if (e.target.classList.contains('modal') || e.target.hasAttribute('data-close')) dismissModal();
  });

  let toastT = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastT);
    toastT = setTimeout(() => { t.hidden = true; }, 2200);
  }

  /* ================= event ================= */

  UI.play.onclick = playClip;
  $('#coverPlay').onclick = playClip;

  $('#start').onclick = () => {
    closeFilterMenus();
    Promise.all([ensureSongsLoaded(), ensureDuelDataLoaded()]).then(() => {
      buildPool();
      loadRun();
      if (S.runDone) { UI.runResult(); return; }
      UI.game();
      load();
    });
  };
  window.addEventListener('hashchange', () => {
    if (location.hash.startsWith('#mg=') && window.TuneUpDailyUI && typeof window.TuneUpDailyUI.openMiniChallenge === 'function') {
      window.TuneUpDailyUI.openMiniChallenge(location.hash);
      return;
    }
    if (location.hash.startsWith('#challenge=') || location.hash.startsWith('#run=') || location.hash.startsWith('#duel=') || location.hash.startsWith('#artist=') || location.hash === '#daily') location.reload();
  });
  if ($('#openDaily')) $('#openDaily').onclick = startDaily;
  $('#retrySong').onclick = () => load(S.song || S.retrySong);
  $('#resultRetry').onclick = () => load(S.song || S.retrySong);
  $('#acceptChallenge').onclick = acceptChallenge;
  $('#leaveChallenge').onclick = () => { history.replaceState(null, '', location.pathname + location.search); UI.lobby(); };
  let leaveModalHandlers = null;
  function openLeaveModal({ title, summary, canFinish, onFinish, onExit }) {
    const modal = $('#leaveRunModal');
    if (!modal) {
      if (typeof onExit === 'function') onExit();
      return;
    }
    leaveModalHandlers = { onFinish, onExit };
    const titleEl = $('#leaveRunTitle');
    if (titleEl && title) titleEl.textContent = title;
    const sumEl = $('#leaveRunSummary');
    if (sumEl) sumEl.textContent = summary || '';
    if ($('#leaveFinishEarly')) $('#leaveFinishEarly').hidden = !canFinish;
    closeAll();
    open(modal);
  }
  $('#back').onclick = () => {
    if (dailyHubSongCb && window.TuneUpDailyUI) {
      dailyHubSongCb = null;
      closeAll();
      window.TuneUpDailyUI.showDailyHub({ keepDay: true });
      return;
    }
    const canConfirmLeave = !S.daily && !S.challenge && !S.runChallenge && !S.runDone;
    const played = S.stages.filter((x) => x && x.done).length;
    const hasProgress = S.stage > 0 || S.done || S.guesses.length > 0 || played > 0;
    if (canConfirmLeave && hasProgress && $('#leaveRunModal')) {
      const total = stageCount();
      const isSpotify = Boolean(S.custom && S.custom.kind === 'spotify');
      const isArtist = Boolean(S.custom && !isSpotify);
      const isCustom = Boolean(S.custom);
      const title = isSpotify
        ? (I18N ? tr('leaveTitle') : 'Leave this playlist?')
        : isArtist
        ? (I18N ? tr('leaveArtistTitle') : 'Leave this artist?')
        : (I18N ? tr('leaveClassicTitle') : 'Leave this run?');
      const summary = played
        ? (isCustom
            ? (I18N ? tr('leaveSongsPlayed', { p: played, t: total, s: score() }) : (played + ' of ' + total + ' songs played · Score ' + score() + '/' + played))
            : (I18N ? tr('leaveStagesPlayed', { p: played, t: total, s: score() }) : (played + ' of ' + total + ' stages played · Score ' + score() + '/' + played)))
        : (isCustom
            ? (I18N ? tr('leaveSongProgress', { s: S.stage + 1, t: total }) : ('Song ' + (S.stage + 1) + ' of ' + total + ' in progress'))
            : (I18N ? tr('leaveStageProgress', { s: S.stage + 1, t: total }) : ('Stage ' + (S.stage + 1) + ' of ' + total + ' in progress')));
      openLeaveModal({
        title,
        summary,
        canFinish: played >= 1,
        onFinish: () => {
          const doneStages = S.stages.filter((x) => x && x.done);
          if (!doneStages.length) { closeAll(); UI.lobby(); return; }
          stopAudio();
          if (S.custom && S.custom.kind === 'spotify') {
            S.stages = doneStages;
            S.custom.rounds = doneStages.length;
            S.stage = doneStages.length - 1;
          } else {
            // Keep fixed 5 slots so unplayed stages display cleanly as "Not played" without spoiling them.
            S.stages = S.stages.map((x) => (x && x.done ? x : null));
          }
          S.song = null;
          S.meta = null;
          S.guesses = [];
          S.done = false;
          S.won = false;
          S.runDone = true;
          saveRun();
          if (!S.custom) {
            // Anti-exploit: ending Classic early resets active Classic song streak (best preserved)
            // and skips recordStats() so partial runs do not pollute All Classic stats.
            const prev = songStreak('classic');
            if (prev.current > 0) LS.set(SONG_STREAK_KEY, { current: 0, best: prev.best });
            UI.streak();
          }
          closeAll();
          UI.runResult();
        },
        onExit: () => {
          closeAll();
          UI.lobby();
        }
      });
      return;
    }
    closeAll();
    UI.lobby();
  };
  if ($('#leaveKeepPlaying')) $('#leaveKeepPlaying').onclick = () => { leaveModalHandlers = null; closeAll(); };
  if ($('#leaveConfirmExit')) {
    $('#leaveConfirmExit').onclick = () => {
      const h = leaveModalHandlers;
      leaveModalHandlers = null;
      if (h && typeof h.onExit === 'function') h.onExit();
      else { closeAll(); UI.lobby(); }
    };
  }
  if ($('#leaveFinishEarly')) {
    $('#leaveFinishEarly').onclick = () => {
      const h = leaveModalHandlers;
      leaveModalHandlers = null;
      if (h && typeof h.onFinish === 'function') h.onFinish();
      else { closeAll(); UI.lobby(); }
    };
  }
  $('#next').onclick = nextStage;
  $('#againRun').onclick = newRun;
  $('#backToMenu').onclick = () => {
    closeAll();
    UI.lobby();
    const focusEl =
      (typeof document.querySelector === 'function' && (
        document.querySelector('#classicSpotifyPanel:not([hidden]) #spotifyUrl') ||
        document.querySelector('#classicArtistPanel:not([hidden]) #openCustom')
      )) ||
      ($('#start') && !$('#start').disabled ? $('#start') : $('#openDailyHub'));
    if (focusEl && typeof focusEl.focus === 'function') focusEl.focus();
  };

  // ---- custom game (main satu artis) ----
  $('#openCustom').onclick = openCustom;
  $('#openStats').onclick = () => { closeAll(); UI.stats(); };

  /* ================= settings & backup ================= */
  let restoreArmedCode = '';
  let resetArmedTimer = 0;
  let resetArmed = false;

  function renderSettings() {
    const sync = (sel, on) => {
      const b = $(sel);
      if (b) b.setAttribute('aria-checked', String(!!on));
    };
    sync('#setAutoplay', settings.autoplay);
    sync('#setSfx', settings.sfx);
    sync('#setHover', settings.hover);
    sync('#setAnim', settings.anim);
    sync('#setVibe', settings.vibe);
    applyAnimSetting();
    applyVibeSetting();
    const langSeg = $('#setLangSeg');
    if (langSeg && typeof langSeg.querySelectorAll === 'function') {
      langSeg.querySelectorAll('[data-lang]').forEach((b) => {
        const on = b.dataset.lang === settings.lang;
        b.setAttribute('aria-checked', String(on));
        b.setAttribute('aria-pressed', String(on));
      });
    }
  }

  function applyLanguage() {
    if (!I18N) return;
    I18N.apply(document);
    UI.buildControls();
    if (typeof syncSpotifyRoundsUI === 'function') syncSpotifyRoundsUI();
    if (typeof updateSpotifyInputHint === 'function') updateSpotifyInputHint();
    if (typeof renderPresetPlaylists === 'function' && $('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden) renderPresetPlaylists();
    if (typeof renderRecentPlaylists === 'function' && $('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden) renderRecentPlaylists();
    syncDailyCommunityLang();
    if (typeof syncDuelLang === 'function') syncDuelLang();
    if (typeof syncArtistLang === 'function') syncArtistLang();
    if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.syncLang === 'function') window.TuneUpDailyUI.syncLang();
    if (window.PlayerFeedback && typeof window.PlayerFeedback.syncLang === 'function') window.PlayerFeedback.syncLang();
    if ($('#game') && !$('#game').hidden) UI.render();
    UI.refreshLobby();
  }

  function disarmSettingsActions() {
    restoreArmedCode = '';
    const rb = $('#backupRestore');
    if (rb) {
      ((rb.querySelector && rb.querySelector('.lbl')) || rb).textContent = I18N ? tr('backupRestore') : 'Restore from code';
      rb.classList.remove('is-armed');
    }
    resetArmed = false;
    clearTimeout(resetArmedTimer);
    const db = $('#resetAllData');
    if (db) { db.textContent = I18N ? tr('resetAllData') : 'Reset all data on this device'; db.classList.remove('is-armed'); }
  }

  function setBackupMsg(txt, kind = '') {
    const elMsg = $('#backupMsg');
    if (!elMsg) return;
    elMsg.textContent = txt || '';
    elMsg.hidden = !txt;
    elMsg.className = 'set-msg' + (kind ? ' ' + kind : '');
  }

  function syncBackupClearBtn() {
    const ta = $('#backupCode');
    const clearBtn = $('#backupClear');
    if (clearBtn) clearBtn.hidden = !ta || !String(ta.value || '').trim();
  }

  function refreshBackupPreview() {
    const ta = $('#backupCode');
    const BK = window.TuneUpBackup;
    if (!ta || !BK) return;
    try {
      const entries = BK.collect(localStorage);
      ta.value = Object.keys(entries).length ? BK.encode(entries) : '';
    } catch (e) {
      ta.value = '';
    }
    syncBackupClearBtn();
  }

  function reloadPersistedState() {
    settings.autoplay = LS.get(SET_KEYS.autoplay, true) !== false;
    settings.sfx = LS.get(SET_KEYS.sfx, true) !== false;
    settings.hover = LS.get(SET_KEYS.hover, true) !== false;
    settings.anim = LS.get(SET_KEYS.anim, true) !== false;
    settings.vibe = LS.get(SET_KEYS.vibe, true) !== false;
    applyAnimSetting();
    applyVibeSetting();
    settings.lang = I18N ? I18N.load(localStorage) : 'en';
    S.genre = normalizeMulti(LS.get('tl:genre', 'all'), GENRE_KEYS);
    S.era = normalizeMulti(LS.get('tl:era', 'all'), ERA_KEYS);
    const v = Number(LS.get('tl:vol', 0.8));
    if (isMobileNoVolume()) {
      S.vol = 1;
      S.muted = false;
    } else {
      S.vol = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0.8;
      S.muted = !!LS.get('tl:muted', false);
    }
    audio.volume = S.muted ? 0 : S.vol;
    if (typeof syncVolumeUI === 'function') syncVolumeUI();
    else {
      if ($('#volume')) $('#volume').value = Math.round(S.vol * 100);
      if ($('#mute')) $('#mute').classList.toggle('muted', S.muted);
    }
    if (syncDuelVolume) syncDuelVolume();
    if (syncArtistVolume) syncArtistVolume();
    syncSummaryVolume();
    syncMiniVolume();
    if (syncDuelHover) syncDuelHover();
    if (typeof reloadSpotifyRounds === 'function') reloadSpotifyRounds();
    if (typeof renderRecentPlaylists === 'function' && $('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden) renderRecentPlaylists();
    for (const k in RUNS) delete RUNS[k];
    for (const k in songHubRuns) delete songHubRuns[k];
    if (clearDuelFreeRuns) clearDuelFreeRuns();
    if (clearArtistFreeRun) clearArtistFreeRun();
    if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.clearFreeSessions === 'function') {
      window.TuneUpDailyUI.clearFreeSessions();
    }
    S.stages = []; S.stage = 0; S.runDone = false;
    renderSettings();
    applyLanguage();
    UI.buildControls();
    UI.refreshLobby();
    if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.refreshLobbyDailyUI === 'function') {
      window.TuneUpDailyUI.refreshLobbyDailyUI();
    }
  }

  function openSettings() {
    if (!$('#settingsModal')) return;
    closeAll();
    disarmSettingsActions();
    renderSettings();
    refreshBackupPreview();
    setBackupMsg('');
    open($('#settingsModal'));
  }

  if ($('#openSettings')) {
    $('#openSettings').onclick = openSettings;
  }
  function switchLanguage(next) {
    if (!I18N) return;
    const target = next === 'es' ? 'es' : 'en';
    if (settings.lang === target) return;
    settings.lang = I18N.set(target, localStorage);
    renderSettings();
    applyLanguage();
    refreshBackupPreview();
    if ($('#lobby') && !$('#lobby').hidden) {
      if (target === 'en' && currentRouteSlug() === 'es') syncRoute('', { title: DEFAULT_TITLE, replace: true });
      else if (target === 'es' && !currentRouteSlug() && !location.search && !location.hash) syncRoute('es', { title: DEFAULT_TITLE_ES, replace: true });
      else if (typeof document !== 'undefined') document.title = lobbyTitle();
    }
    toast(settings.lang === 'es' ? 'Idioma cambiado a español' : 'Language set to English');
  }
  if ($('#setLangSeg')) {
    $('#setLangSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-lang]');
      if (!b) return;
      switchLanguage(b.dataset.lang);
    });
  }
  const guideModes = $('.guide-modes');
  if (guideModes && typeof guideModes.addEventListener === 'function') {
    guideModes.addEventListener('click', (e) => {
      const a = e.target.closest('[data-mode-link]');
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const mode = a.dataset.modeLink;
      if (mode === 'lang-en' || mode === 'lang-es') {
        e.preventDefault();
        switchLanguage(mode === 'lang-es' ? 'es' : 'en');
        return;
      }
      e.preventDefault();
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (err) {}
      if (mode === 'daily') {
        if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.showDailyHub === 'function') window.TuneUpDailyUI.showDailyHub();
        else startDaily();
      } else if (mode === 'classic' || mode === 'artist' || mode === 'spotify') {
        if ($('#lobby') && $('#lobby').hidden) UI.lobby();
        setClassicTab(mode);
        const focusEl = mode === 'classic' ? $('#start') : mode === 'artist' ? $('#openCustom') : $('#spotifyUrl');
        if (focusEl && typeof focusEl.focus === 'function') { try { focusEl.focus(); } catch (err) {} }
      } else if (mode === 'duel') {
        if (launchDuelMode) launchDuelMode();
      } else if (mode === 'detective') {
        if (launchArtistMode) launchArtistMode('free');
      } else if (['cover', 'mv', 'hair', 'fact', 'lyric', 'finish'].includes(mode)) {
        if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.startFreeMiniGame === 'function') {
          window.TuneUpDailyUI.startFreeMiniGame(mode);
        }
      }
    });
  }
  if ($('#setAutoplay')) {
    $('#setAutoplay').onclick = () => {
      settings.autoplay = !settings.autoplay;
      LS.set(SET_KEYS.autoplay, settings.autoplay);
      renderSettings();
      refreshBackupPreview();
      toast(I18N ? tr(settings.autoplay ? 'toastAutoplayOn' : 'toastAutoplayOff') : (settings.autoplay ? 'Auto-play on reveal enabled' : 'Auto-play on reveal off'));
    };
  }
  if ($('#setSfx')) {
    $('#setSfx').onclick = () => {
      settings.sfx = !settings.sfx;
      LS.set(SET_KEYS.sfx, settings.sfx);
      renderSettings();
      refreshBackupPreview();
      if (settings.sfx) playSfx('near');
      toast(I18N ? tr(settings.sfx ? 'toastSfxOn' : 'toastSfxOff') : (settings.sfx ? 'Sound effects on' : 'Sound effects off'));
    };
  }
  if ($('#setHover')) {
    $('#setHover').onclick = () => {
      settings.hover = !settings.hover;
      LS.set(SET_KEYS.hover, settings.hover);
      renderSettings();
      if (syncDuelHover) syncDuelHover();
      refreshBackupPreview();
      toast(I18N ? tr(settings.hover ? 'toastHoverOn' : 'toastHoverOff') : (settings.hover ? 'Hover play on' : 'Hover play off'));
    };
  }
  if ($('#setAnim')) {
    $('#setAnim').onclick = () => {
      settings.anim = !settings.anim;
      LS.set(SET_KEYS.anim, settings.anim);
      renderSettings();
      refreshBackupPreview();
      toast(I18N ? tr(settings.anim ? 'toastAnimOn' : 'toastAnimOff') : (settings.anim ? 'Animations on' : 'Animations off'));
    };
  }
  if ($('#setVibe')) {
    $('#setVibe').onclick = () => {
      settings.vibe = !settings.vibe;
      LS.set(SET_KEYS.vibe, settings.vibe);
      renderSettings();
      refreshBackupPreview();
      toast(I18N ? tr(settings.vibe ? 'toastVibeOn' : 'toastVibeOff') : (settings.vibe ? 'Dynamic album color on' : 'Dynamic album color off'));
    };
  }
  if ($('#achToast')) {
    $('#achToast').onclick = () => {
      dismissAchievementToast();
      UI.stats('badges');
    };
  }
  if ($('#backupCode')) {
    $('#backupCode').addEventListener('input', () => {
      if (restoreArmedCode) disarmSettingsActions();
      syncBackupClearBtn();
    });
  }
  if ($('#backupClear')) {
    $('#backupClear').onclick = () => {
      const ta = $('#backupCode');
      if (!ta) return;
      disarmSettingsActions();
      ta.value = '';
      syncBackupClearBtn();
      setBackupMsg(I18N ? tr('msgBackupCleared') : 'Cleared — paste a backup code to restore.', 'ok');
      try { ta.focus(); } catch (e) {}
    };
  }
  if ($('#backupPaste')) {
    $('#backupPaste').onclick = async () => {
      const ta = $('#backupCode');
      if (!ta) return;
      disarmSettingsActions();
      let pasted = '';
      try {
        if (navigator.clipboard && typeof navigator.clipboard.readText === 'function') {
          pasted = String(await navigator.clipboard.readText() || '').trim();
        }
      } catch (e) {
        pasted = '';
      }
      if (pasted) {
        ta.value = pasted;
        syncBackupClearBtn();
        setBackupMsg(I18N ? tr('msgBackupPasted') : 'Code pasted — tap "Restore from code" to apply.', 'ok');
        try { ta.focus(); } catch (e) {}
      } else {
        ta.value = '';
        syncBackupClearBtn();
        setBackupMsg(I18N ? tr('msgBackupPasteManual') : 'Box cleared — press Ctrl+V or long-press to paste your code.', 'ok');
        try { ta.focus(); } catch (e) {}
      }
    };
  }
  if ($('#backupCopy')) {
    $('#backupCopy').onclick = async () => {
      const BK = window.TuneUpBackup;
      if (!BK) return;
      disarmSettingsActions();
      let entries;
      try { entries = BK.collect(localStorage); } catch (e) { entries = {}; }
      const keys = Object.keys(entries);
      if (!keys.length) {
        setBackupMsg(I18N ? tr('msgBackupEmpty') : 'No saved progress yet — play a round or change a setting first.', 'err');
        return;
      }
      const code = BK.encode(entries);
      if ($('#backupCode')) $('#backupCode').value = code;
      syncBackupClearBtn();
      let copied = false;
      try {
        await navigator.clipboard.writeText(code);
        copied = true;
      } catch (e) {
        copied = copyTextSync(code);
      }
      if (copied) {
        const unit = I18N ? tr(keys.length === 1 ? 'unitItem' : 'unitItems') : (keys.length === 1 ? 'item' : 'items');
        setBackupMsg(I18N ? tr('msgBackupCopiedItems', { n: keys.length, unit }) : 'Backup code copied (' + keys.length + ' ' + unit + '). Paste it on another device to restore.', 'ok');
        toast(I18N ? tr('toastBackupCopied') : 'Backup code copied!');
      } else {
        setBackupMsg(I18N ? tr('toastBackupManual') : 'Code generated above — select and copy it manually.', 'ok');
      }
    };
  }
  if ($('#backupRestore')) {
    $('#backupRestore').onclick = () => {
      const BK = window.TuneUpBackup;
      const ta = $('#backupCode');
      const btn = $('#backupRestore');
      if (!BK || !ta || !btn) return;
      const raw = String(ta.value || '').trim();
      const parsed = BK.decode(raw);
      if (!parsed.ok) {
        disarmSettingsActions();
        setBackupMsg(parsed.error, 'err');
        return;
      }
      if (restoreArmedCode !== raw) {
        disarmSettingsActions();
        restoreArmedCode = raw;
        ((btn.querySelector && btn.querySelector('.lbl')) || btn).textContent = I18N ? tr('confirmRestore') : 'Confirm restore';
        btn.classList.add('is-armed');
        const unit = I18N ? tr(parsed.count === 1 ? 'unitItem' : 'unitItems') : (parsed.count === 1 ? 'item' : 'items');
        setBackupMsg(I18N ? tr('msgBackupValid', { n: parsed.count, unit }) : 'Valid backup (' + parsed.count + ' ' + unit + '). Click "Confirm restore" to replace progress on this device.', 'ok');
        return;
      }
      try {
        const written = BK.restore(localStorage, parsed.entries);
        disarmSettingsActions();
        reloadPersistedState();
        refreshBackupPreview();
        const unit = I18N ? tr(written === 1 ? 'unitItem' : 'unitItems') : (written === 1 ? 'item' : 'items');
        setBackupMsg(I18N ? tr('msgBackupRestored', { n: written, unit }) : 'Restored ' + written + ' ' + unit + '! Your stats, streaks, and settings are loaded.', 'ok');
        toast(I18N ? tr('toastRestored') : 'Progress restored!');
      } catch (e) {
        disarmSettingsActions();
        setBackupMsg(I18N ? tr('msgBackupSaveErr') : 'Could not save restored data in this browser.', 'err');
      }
    };
  }
  if ($('#resetAllData')) {
    $('#resetAllData').onclick = () => {
      const BK = window.TuneUpBackup;
      const btn = $('#resetAllData');
      if (!BK || !btn) return;
      if (!resetArmed) {
        disarmSettingsActions();
        resetArmed = true;
        btn.textContent = I18N ? tr('resetAllConfirm') : 'Click again to erase all stats, streaks & settings';
        btn.classList.add('is-armed');
        resetArmedTimer = setTimeout(() => { disarmSettingsActions(); }, 6000);
        return;
      }
      try { BK.clear(localStorage); } catch (e) {}
      disarmSettingsActions();
      reloadPersistedState();
      if ($('#backupCode')) $('#backupCode').value = '';
      syncBackupClearBtn();
      setBackupMsg(I18N ? tr('msgBackupErased') : 'All TuneUp data on this device has been erased.', 'ok');
      toast(I18N ? tr('toastAllReset') : 'All data reset');
    };
  }
  renderSettings();

  $('#openFeedback').onclick = () => {
    stopAudio();
    if (stopDuelAudio) stopDuelAudio();
    if (stopArtistAudio) stopArtistAudio();
    const inDuelMode = $('#duel') && !$('#duel').hidden;
    const inArtistMode = $('#artistGame') && !$('#artistGame').hidden;
    const inGameMode = $('#game') && !$('#game').hidden;
    const artistMode = S.custom && (!S.runChallenge || S.runChallenge.artistId);
    const activeTrackId = inGameMode && ((S.meta && S.meta.trackId) || (S.song && S.song.trackId));
    const details = [inDuelMode ? 'Mode: Music Duel'
      : inArtistMode ? 'Mode: Artist Detective'
      : S.daily ? 'Mode: Daily ' + S.daily.day
      : (S.challenge || S.runChallenge) ? ('Mode: Friend challenge' + (S.runChallenge && S.runChallenge.artistLabel ? ' — ' + S.runChallenge.artistLabel : ''))
      : S.custom ? (S.custom.kind === 'spotify' ? 'Mode: Spotify playlist — ' : 'Mode: Custom artist — ') + S.custom.label
      : 'Mode: Free play',
      inGameMode && !S.daily && !S.challenge
        ? ('Stage: ' + (artistMode ? 'Song ' + (S.stage + 1) : D().label))
        : '',
      activeTrackId ? 'Track ID: ' + activeTrackId : '',
      S.done && S.meta ? 'Song: ' + S.meta.title + ' — ' + S.meta.artist : ''].filter(Boolean).join('\n');
    closeAll();
    window.PlayerFeedback.open(details);
  };
  $('#reportSong').onclick = () => {
    if (!S.done || !S.song || !S.meta) return;
    const meta = S.meta, song = S.song;
    const short = value => String(value || '').slice(0, 110);
    const details = [
      'Mode: ' + gameMode(),
      'Track ID: ' + short(meta.trackId || song.trackId),
      'Song: ' + short(meta.title) + ' — ' + short(meta.artist),
      'Catalogue: ' + short(song.title) + ' — ' + short(song.artist)
    ].join('\n').slice(0, 600);
    stopAudio(); closeAll();
    window.PlayerFeedback.openSong(details);
  };
  let artistT = 0, artistReq = 0;
  $('#artistQ').addEventListener('input', () => {
    if ($('#artistClear')) $('#artistClear').hidden = !$('#artistQ').value;
    const v = $('#artistQ').value.trim();
    clearTimeout(artistT);
    if (v.length < 2) {
      $('#artistResults').hidden = true; $('#artistResults').innerHTML = '';
      renderQuickArtists(true);
      return;
    }
    const my = ++artistReq;
    artistT = setTimeout(async () => {
      let list = [];
      try { list = await searchArtists(v); } catch (e) { list = []; }
      if (!list.length) list = localArtistMatches(v);
      if (my === artistReq) renderArtists(list);
    }, 260);
  });
  if ($('#artistClear')) {
    $('#artistClear').onclick = () => {
      clearTimeout(artistT);
      artistReq++;
      $('#artistQ').value = '';
      $('#artistClear').hidden = true;
      $('#artistResults').hidden = true;
      $('#artistResults').innerHTML = '';
      renderQuickArtists(true);
      $('#artistQ').focus();
    };
  }
  $('#artistQ').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = $('#artistResults').querySelector('.artist-row');
      if (first) startCustom(first.dataset.id, first.dataset.name);
    }
  });
  $('#artistResults').addEventListener('click', (e) => {
    const b = e.target.closest('.artist-row');
    if (b && !b.disabled) startCustom(b.dataset.id, b.dataset.name);
  });
  if ($('#customQuick')) {
    $('#customQuick').addEventListener('click', (e) => {
      const clr = e.target.closest('#clearRecentArtists');
      if (clr && !clr.disabled) { clearRecentArtists(); return; }
      const sur = e.target.closest('#surprisePopularArtist');
      if (sur && !sur.disabled) { surprisePopularArtist(); return; }
      const ref = e.target.closest('#refreshPopularArtists');
      if (ref && !ref.disabled) { refreshPopularArtists(); return; }
      const b = e.target.closest('.artist-chip');
      if (b && !b.disabled) startCustom(b.dataset.id, b.dataset.name);
    });
  }
  if ($('#statsTabs')) {
    $('#statsTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-tab]');
      if (b) UI.stats(b.dataset.tab);
    });
  }
  $('#shareStage').onclick = () => {
    try {
      const at = S.guesses.findIndex((g) => g.t === 'right');
      const link = (S.meta && S.meta.trackId && window.TrackChallenge)
        ? window.TrackChallenge.create(siteUrl(), S.meta.trackId, S.won ? at + 1 : 0)
        : siteUrl();
      salin(link, 'challenge_copy');
    } catch (e) { toast(I18N ? tr('toastCantShare') : 'This recording cannot be shared right now. Try another song.'); }
  };
  UI.skipBtn.onclick = () => { if (S.done) UI.result(); else skip(); };

  UI.q.addEventListener('input', () => {
    $('#clear').hidden = !UI.q.value;
    const v = UI.q.value.trim();
    if (v.length < 1) {
      UI.closeDD();
      setSearchingMode(false);
      return;
    }
    UI.openDD(searchIndex(v));
  });
  UI.q.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); UI.move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); UI.move(-1); }
    else if (e.key === 'Escape') { UI.closeDD(); }
    else if (e.key === 'Enter') {
      e.preventDefault();
      if (!UI.dd.hidden && UI.sel >= 0) UI.choose(UI.sel);
      else if (!UI.dd.hidden && UI.list.length === 1 && !S.guesses.some((g) => sameStageGuess(g, UI.list[0]))) UI.choose(0);
      else toast(I18N ? tr('pickFromList') : 'Pick a song from the list first');
    }
  });
  const reopenDD = () => {
    if (S.done || !UI.dd.hidden) return;
    const v = UI.q.value.trim();
    if (v.length >= 1) UI.openDD(searchIndex(v));
  };
  if (UI.dd && typeof UI.dd.addEventListener === 'function') {
    UI.dd.addEventListener('pointerdown', () => { UI.ddInteracting = true; });
  }
  document.addEventListener('pointerdown', (e) => {
    const insideMulti = e.target && typeof e.target.closest === 'function' && e.target.closest('.multi-drop');
    if (!insideMulti) closeFilterMenus();
    if (UI.dd.hidden) return;
    const inside = e.target && typeof e.target.closest === 'function' && e.target.closest('.search');
    if (!inside) UI.closeDD();
  });
  UI.q.addEventListener('focus', () => { UI.ddInteracting = false; reopenDD(); scrollSearchIntoView(UI.q); });
  UI.q.addEventListener('click', () => { UI.ddInteracting = false; reopenDD(); scrollSearchIntoView(UI.q); });
  UI.q.addEventListener('blur', () => setTimeout(() => {
    if (UI.ddInteracting || document.activeElement === UI.q) return;
    UI.closeDD();
    if (document.activeElement !== $('#agQ')) setSearchingMode(false);
  }, 120));
  if (typeof window !== 'undefined' && window.visualViewport && typeof window.visualViewport.addEventListener === 'function') {
    searchMaxViewportH = Math.max(window.innerHeight || 0, Math.round(window.visualViewport.height || 0));
    window.visualViewport.addEventListener('resize', () => {
      const vv = window.visualViewport;
      const curH = Math.round((vv && vv.height) || window.innerHeight || 0);
      const fullH = Math.max(searchMaxViewportH, window.innerHeight || 0, curH);
      if (!isSearchingActive || curH > searchMaxViewportH) searchMaxViewportH = fullH;
      const ae = document.activeElement;
      const isSearchInput = ae === UI.q || ae === $('#agQ');
      if (fullH - curH >= 100) {
        searchKeyboardOpen = true;
        if (isSearchInput) scrollSearchIntoView(ae, true);
      } else if (searchKeyboardOpen && fullH - curH < 60) {
        searchKeyboardOpen = false;
        if (ae === UI.q) {
          if (typeof UI.q.blur === 'function') UI.q.blur();
          UI.closeDD();
        } else if (ae === $('#agQ')) {
          if (typeof ae.blur === 'function') ae.blur();
          if ($('#agDD')) $('#agDD').hidden = true;
          ae.setAttribute('aria-expanded', 'false');
        }
        setSearchingMode(false);
      }
    });
  }
  $('#clear').onpointerdown = (e) => e.preventDefault();
  $('#clear').onclick = () => { UI.clearInput(); setSearchingMode(false); };

  const inGame = () => !$('#game').hidden;
  const inDuel = () => $('#duel') && !$('#duel').hidden;
  const inArtist = () => $('#artistGame') && !$('#artistGame').hidden;
  document.addEventListener('keydown', (e) => {
    const typing = e.target === UI.q || e.target === $('#agQ');
    if (e.key === 'Escape') { if (closeFilterMenus()) return; dismissModal(); return; }
    // Dialogs and focused controls keep their native keyboard behavior.
    if (document.querySelector('.modal:not([hidden])') || !$('#challengeIntro').hidden) return;
    if (!typing && e.target.closest('button, input, select, textarea, a')) return;
    if (inArtist()) {
      const doneBanner = $('#agResultBanner') && !$('#agResultBanner').hidden;
      if (!typing && doneBanner) {
        if (e.code === 'Space' && $('#agResultArt')) { e.preventDefault(); $('#agResultArt').click(); }
        else if (e.key === 'Enter' && $('#agNextBtn')) { e.preventDefault(); $('#agNextBtn').click(); }
      }
      return;
    }
    if (inDuel()) {
      if (e.key === 'ArrowUp' && !$('#duelLater').disabled) { e.preventDefault(); $('#duelLater').click(); }
      else if (e.key === 'ArrowDown' && !$('#duelEarlier').disabled) { e.preventDefault(); $('#duelEarlier').click(); }
      else if (e.code === 'Space') {
        e.preventDefault();
        const playingA = $('#duelPlayA') && $('#duelPlayA').dataset.s === 'playing';
        const btn = playingA ? $('#duelPlayA') : $('#duelPlayB');
        if (btn) btn.click();
      }
      return;
    }
    if (!inGame()) {
      // di lobi, Enter = mulai main sesuai tab aktif Classic
      if (!$('#lobby').hidden && e.key === 'Enter') {
        if ($('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden && $('#loadSpotifyBtn')) {
          e.preventDefault();
          $('#loadSpotifyBtn').click();
        } else if ($('#classicArtistPanel') && !$('#classicArtistPanel').hidden && $('#openCustom')) {
          e.preventDefault();
          $('#openCustom').click();
        } else if (!$('#start').disabled) {
          e.preventDefault();
          $('#start').click();
        }
      }
      return;
    }
    if (e.code === 'Space' && !typing) { e.preventDefault(); playClip(); }
    if (e.key === 'Tab' && !typing && !e.shiftKey && !S.done) { e.preventDefault(); skip(); }
  });

  function syncVolumeUI() {
    const volEl = $('#volume');
    const muteEl = $('#mute');
    const pct = Math.round((S.muted ? 0 : S.vol) * 100);
    if (volEl) {
      volEl.value = Math.round(S.vol * 100);
      if (volEl.style && typeof volEl.style.setProperty === 'function') {
        volEl.style.setProperty('--vol-pct', pct + '%');
      }
      const wrap = typeof volEl.closest === 'function' ? volEl.closest('.vol') : null;
      if (wrap && wrap.classList) wrap.classList.toggle('is-muted', S.muted || S.vol <= 0);
    }
    if (muteEl && muteEl.classList) muteEl.classList.toggle('muted', S.muted || S.vol <= 0);
  }
  $('#volume').oninput = (e) => {
    S.vol = e.target.value / 100;
    S.muted = S.vol <= 0;
    LS.set('tl:vol', S.vol); LS.set('tl:muted', S.muted);
    audio.volume = S.muted ? 0 : S.vol;
    if (syncDuelVolume) syncDuelVolume();
    if (syncArtistVolume) syncArtistVolume();
    syncSummaryVolume();
    syncMiniVolume();
    syncVolumeUI();
  };
  $('#mute').onclick = () => {
    if (S.muted && S.vol <= 0) { S.vol = 0.8; LS.set('tl:vol', S.vol); }
    S.muted = !S.muted;
    LS.set('tl:muted', S.muted);
    audio.volume = S.muted ? 0 : S.vol;
    if (syncDuelVolume) syncDuelVolume();
    if (syncArtistVolume) syncArtistVolume();
    syncSummaryVolume();
    syncMiniVolume();
    syncVolumeUI();
  };
  syncVolumeUI();

  $('#reset').onclick = () => {
    LS.del(statKey());
    UI.stats();
    toast(I18N ? tr('toastStatsReset') : 'Stats reset');
  };

  function copyTextSync(txt) {
    const ta = el('textarea');
    ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    let copied = false;
    try { copied = document.execCommand('copy'); }
    catch (e) { /* Caller shows failure below. */ }
    ta.remove();
    return copied;
  }

  async function salin(txt, eventName, modeOverride) {
    const mode = modeOverride || gameMode();
    let copied = false;
    try {
      await navigator.clipboard.writeText(txt);
      copied = true;
    } catch (e) {
      copied = copyTextSync(txt);
    }
    toast(copied ? (I18N ? tr('toastCopiedFriend') : 'Copied — paste it to a friend') : (I18N ? tr('toastCopyFailed') : 'Copy failed'));
    if (copied && eventName) trackActivity(eventName, { mode });
    return copied;
  }

  $('#share').onclick = () => salin(challengeUrlForRun(), 'result_copy');
  if ($('#runCardBtn')) {
    $('#runCardBtn').onclick = () => {
      const isSp = !!(S.custom && S.custom.kind === 'spotify');
      const total = stageCount();
      const subtitle = S.daily
        ? S.daily.day
        : S.custom
        ? (S.custom.label || 'Custom')
        : [
            S.genre === 'all' ? null : formatMulti(S.genre, GENRE_KEYS, genreLabel, 2),
            S.era === 'all' ? null : formatMulti(S.era, ERA_KEYS, eraLabel, 2)
          ].filter(Boolean).join(' · ') || 'All genres & eras';
      let chLink = siteUrl();
      try { chLink = challengeUrlForRun(); } catch (e) {}
      shareScoreCard({
        kind: 'run',
        mode: S.daily ? 'daily' : S.custom ? 'custom' : 'classic',
        isSpotify: isSp,
        playlistSource: isSp ? (S.custom.playlistSource || 'spotify') : '',
        total,
        ladder: LADDER,
        stages: S.stages,
        day: S.daily ? S.daily.day : '',
        streak: S.daily ? dailyStreak().current : 0,
        subtitle,
        verdict: ($('#verdictRun') && $('#verdictRun').textContent) || '',
        url: siteUrl(),
        shareText: 'TuneUp · ' + subtitle + '\n' + chLink
      });
    };
  }
  if ($('#openParty')) {
    $('#openParty').onclick = () => openPartyRoom('');
  }
  if ($('#artistQuizLinks')) {
    $('#artistQuizLinks').addEventListener('click', (e) => {
      const a = e.target && e.target.closest ? e.target.closest('a[data-artist-quiz]') : null;
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      const qSlug = a.dataset.artistQuiz || '';
      const qId = a.dataset.artistId || ('local:' + (a.dataset.artistName || ''));
      const qName = a.dataset.artistName || a.textContent.trim();
      if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
        window.scrollTo({ top: 0, behavior: settings.anim ? 'smooth' : 'auto' });
      }
      startCustom(qId, qName, true, qSlug);
    });
  }
  if (typeof document !== 'undefined' && typeof document.querySelector === 'function') {
    const modeNav = document.querySelector('.guide-modes');
    if (modeNav && typeof modeNav.addEventListener === 'function') {
      modeNav.addEventListener('click', (e) => {
        const a = e.target && e.target.closest ? e.target.closest('a[data-mode-link="party"]') : null;
        if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (typeof window !== 'undefined' && typeof window.scrollTo === 'function') {
          window.scrollTo({ top: 0, behavior: settings.anim ? 'smooth' : 'auto' });
        }
        openPartyRoom('');
      });
    }
  }

  audio.addEventListener('ended', stopAudio);
  audio.addEventListener('pause', () => {
    if (playing && !audio.ended) stopAudio();
  });
  audio.addEventListener('error', () => {
    if (!S.loading && S.meta && !$('#game').hidden) audioFailure();
  });
  audio.addEventListener('waiting', () => {
    if (!playing) return;
    UI.playState('loading');
    UI.status('Buffering audio…');
    clearTimeout(bufferTimer);
    bufferTimer = setTimeout(() => { if (playing) audioFailure(); }, 12000);
  });
  audio.addEventListener('playing', () => {
    clearTimeout(bufferTimer);
    if (playing) { UI.playState('playing'); UI.status(''); }
  });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) return;
    // Pause only active unsolved guessing clips (0.1s–15s) or unsolved Finish the Lyric stops so throttled background rAF cannot leak past the clip limit.
    if (!S.done && (playing || playPending)) stopAudio();
    if (miniSegStopSec !== null && miniAudio && !miniAudio.paused) pauseMiniAudio();
  });

  /* ================= mulai ================= */

  (() => {
    const Duel = window.ReleaseDuel;
    if (!Duel || !$('#duel') || !$('#openDuel')) return;
    const duelPools = { streams: null, year: null };
    onCatalogHydrate.push(() => { duelPools.streams = null; duelPools.year = null; });
    const getDuelPool = (kind) => {
      const k = kind === 'streams' ? 'streams' : 'year';
      if (!duelPools[k] || !duelPools[k].length) {
        duelPools[k] = k === 'streams'
          ? Duel.buildPool(ALL, window.DUEL_STREAMS_V1, 'streams')
          : Duel.buildPool(ALL, window.DUEL_STREAMS_V1, 'year');
      }
      return duelPools[k];
    };
    const readBest = (kind) => Math.max(0, Number(LS.get(DUEL_BEST_KEYS[kind] || DUEL_BEST_KEYS.year, 0)) || 0);
    const duelPos = new Map();
    const slotPlayers = {
      a: { audio: null, preview: '', slug: '' },
      b: { audio: null, preview: '', slug: '' }
    };
    let duelAudioEpoch = 0, activeSlot = null, lastMouseCard = null, manualPausedSlot = null, failedHoverSlug = '';
    let lastMouseX = -1, lastMouseY = -1;
    const isPointInEl = (el, x, y) => {
      if (!el || x < 0 || y < 0 || typeof el.getBoundingClientRect !== 'function') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    };
    const detectHoveredDuelSlot = () => {
      const cardB = $('#duelB'), cardA = $('#duelA');
      if (cardB && ((typeof cardB.matches === 'function' && cardB.matches(':hover')) || isPointInEl(cardB, lastMouseX, lastMouseY))) return 'b';
      if (cardA && ((typeof cardA.matches === 'function' && cardA.matches(':hover')) || isPointInEl(cardA, lastMouseX, lastMouseY))) return 'a';
      return lastMouseCard;
    };
    let hoverPlayEnabled = settings.hover;
    const syncHoverToggle = () => {
      const btn = $('#duelHoverToggle');
      if (!btn) return;
      btn.setAttribute('aria-checked', String(hoverPlayEnabled));
      btn.setAttribute('aria-pressed', String(hoverPlayEnabled));
      btn.title = hoverPlayEnabled
        ? (settings.lang === 'es' ? 'Reproducir al pasar activado — haz clic para desactivar' : 'Hover play is on — click to disable auto-play on hover')
        : (settings.lang === 'es' ? 'Reproducir al pasar desactivado — haz clic para activar' : 'Hover play is off — click to auto-play when hovering a song card');
    };
    syncDuelHover = () => {
      hoverPlayEnabled = settings.hover;
      syncHoverToggle();
      if (!hoverPlayEnabled && activeSlot && lastMouseCard === activeSlot) stopDuelAudio();
    };
    let duelTimer = 0, duelEpoch = 0;
    const ds = { kind: 'streams', a: null, b: null, score: 0, best: 0, newBest: false, seen: new Set(), history: [], busy: false, over: false, challenge: null, queue: [], qIndex: 0, pendingNext: null };
    // Park unfinished free-play runs per deck in memory (matching Classic RUNS): switching
    // Spotify Streams <-> Release Year or returning via Change mode resumes the exact pair & score.
    const duelFreeRuns = { streams: null, year: null };
    const duelHubRuns = Object.create(null);
    const hubDuelKey = (slot) => (slot ? (slot.seed + (slot.isArchive ? ':arch' : '')) : '');
    clearDuelFreeRuns = () => {
      duelFreeRuns.streams = null;
      duelFreeRuns.year = null;
      for (const k in duelHubRuns) delete duelHubRuns[k];
    };
    function saveDuelHubRun() {
      if (!ds.hubSlot || !ds.a || !ds.b || ds.over) return;
      duelHubRuns[hubDuelKey(ds.hubSlot)] = {
        kind: ds.kind,
        a: ds.a,
        b: ds.b,
        score: ds.score,
        seen: new Set(ds.seen),
        history: ds.history.slice(),
        queue: ds.queue.slice(),
        qIndex: ds.qIndex,
        hubTotal: ds.hubTotal,
        hubPlayed: ds.hubPlayed
      };
    }
    function saveDuelFreeRun() {
      if (ds.hubSlot || ds.challenge || !ds.a || !ds.b || ds.over) return;
      if (ds.kind !== 'streams' && ds.kind !== 'year') return;
      duelFreeRuns[ds.kind] = {
        kind: ds.kind,
        a: ds.a,
        b: ds.b,
        score: ds.score,
        best: ds.best,
        newBest: ds.newBest,
        seen: new Set(ds.seen),
        history: ds.history.slice()
      };
    }

    const btnOf = (slot) => slot === 'a' ? $('#duelPlayA') : $('#duelPlayB');
    const cardOf = (slot) => slot === 'a' ? $('#duelA') : $('#duelB');
    const setPlayBtn = (slot, state) => {
      const btn = btnOf(slot), card = cardOf(slot);
      if (btn) btn.dataset.s = state;
      if (card) card.classList.toggle('playing', state === 'playing');
    };
    const pauseSlot = (slot) => {
      if (activeSlot === slot) activeSlot = null;
      const sp = slotPlayers[slot];
      if (sp && sp.audio) {
        sp.audio.pause();
        if (sp.slug && Number.isFinite(sp.audio.currentTime) && !sp.audio.ended) {
          duelPos.set(sp.slug, sp.audio.currentTime);
        }
      }
      setPlayBtn(slot, 'idle');
      if (!activeSlot) clearMediaSessionState('paused');
    };

    stopDuelAudio = () => {
      duelAudioEpoch++;
      activeSlot = null;
      pauseSlot('a');
      pauseSlot('b');
    };
    syncDuelVolume = () => {
      const v = S.muted ? 0 : S.vol;
      for (const slot of ['a', 'b']) {
        if (slotPlayers[slot].audio) slotPlayers[slot].audio.volume = v;
      }
    };
    stopDuel = () => {
      clearTimeout(duelTimer);
      duelEpoch++;
      lastMouseCard = null;
      manualPausedSlot = null;
      failedHoverSlug = '';
      ds.busy = false;
      ds.over = false;
      ds.pendingNext = null;
      if (ds.challenge) {
        ds.challenge = null;
        ds.queue = [];
        ds.qIndex = 0;
        if (location.hash.startsWith('#duel=')) history.replaceState(null, '', location.pathname + location.search);
      }
      stopDuelAudio();
      clearAmbientArt();
    };
    duelEnded = () => ds.over;

    function ensureSlotAudio(slot) {
      const sp = slotPlayers[slot];
      if (sp.audio) return sp;
      const a = new Audio();
      a.preload = 'auto';
      a.addEventListener('ended', () => {
        if (sp.slug) duelPos.delete(sp.slug);
        if (activeSlot === slot) activeSlot = null;
        setPlayBtn(slot, 'idle');
        if (!activeSlot) clearMediaSessionState('paused');
      });
      a.addEventListener('pause', () => {
        if (activeSlot === slot && !a.ended) pauseSlot(slot);
      });
      a.addEventListener('error', () => {
        if (activeSlot !== slot) return;
        activeSlot = null;
        setPlayBtn(slot, 'idle');
        $('#duelStatus').textContent = I18N ? tr('duelPreviewUnavail') : 'Preview unavailable right now — you can still guess!';
      });
      sp.audio = a;
      return sp;
    }

    async function playDuelSlot(slot, isHover = false) {
      const song = slot === 'a' ? ds.a : ds.b;
      if (!song || $('#duel').hidden || ds.over) return;
      if (!isHover && typeof unlockSfx === 'function') unlockSfx();
      stopAudio();
      const other = slot === 'a' ? 'b' : 'a';
      if (activeSlot === other) pauseSlot(other);
      const myEpoch = ++duelAudioEpoch;
      activeSlot = slot;
      const sp = slotPlayers[slot];
      const fastResume = sp.audio && sp.slug === song.slug && sp.preview;

      try {
        let previewUrl = fastResume ? sp.preview : '';
        if (!previewUrl) {
          setPlayBtn(slot, 'loading');
          const meta = await resolve(song);
          if (myEpoch !== duelAudioEpoch || activeSlot !== slot || $('#duel').hidden || !meta || !meta.preview) return;
          previewUrl = meta.preview;
        }
        ensureSlotAudio(slot);
        sp.audio.volume = S.muted ? 0 : S.vol;
        if (sp.slug !== song.slug || sp.preview !== previewUrl) {
          sp.slug = song.slug;
          sp.preview = previewUrl;
          sp.audio.src = previewUrl;
          const saved = duelPos.get(song.slug) || 0;
          if (saved > 0.05) {
            const applySaved = () => {
              if (myEpoch !== duelAudioEpoch || activeSlot !== slot || $('#duel').hidden) return;
              try {
                const cap = Number.isFinite(sp.audio.duration) ? Math.max(0, sp.audio.duration - 0.3) : saved;
                sp.audio.currentTime = Math.min(saved, cap);
              } catch (e) {}
            };
            if (sp.audio.readyState >= 1) applySaved();
            else sp.audio.addEventListener('loadedmetadata', applySaved, { once: true });
          }
        }
        await sp.audio.play();
        if (myEpoch !== duelAudioEpoch || activeSlot !== slot || $('#duel').hidden) {
          sp.audio.pause();
          return;
        }
        setPlayBtn(slot, 'playing');
        $('#duelStatus').textContent = '';
        if (song && song.art) setAmbientArt(song.art);
        claimAudioFocus({
          title: song.title || 'TuneUp',
          artist: song.artist || 'Music Duel',
          art: song.art || '',
          onPlay: () => playDuelSlot(slot, false),
          onPause: () => stopDuelAudio()
        });
      } catch (err) {
        if (myEpoch !== duelAudioEpoch || activeSlot !== slot) return;
        activeSlot = null;
        setPlayBtn(slot, 'idle');
        if (err && err.name === 'NotAllowedError') {
          if (isHover) failedHoverSlug = song.slug;
          else $('#duelStatus').textContent = I18N ? tr('duelAudioPaused') : 'Browser paused audio — tap ▶ again to listen.';
        } else {
          if (isHover) failedHoverSlug = song.slug;
          $('#duelStatus').textContent = I18N ? tr('duelPreviewUnavail') : 'Preview unavailable right now — you can still guess!';
        }
      }
    }

    function toggleDuelPreview(slot) {
      if (typeof unlockSfx === 'function') unlockSfx();
      if (activeSlot === slot) {
        manualPausedSlot = slot;
        duelAudioEpoch++;
        activeSlot = null;
        pauseSlot(slot);
        return;
      }
      manualPausedSlot = null;
      playDuelSlot(slot, false);
    }

    function syncDuelChrome(a) {
      const isStreams = ds.kind === 'streams';
      const mA = Duel.formatMetric(a, ds.kind);
      $('#duelModeLabel').textContent = isStreams ? 'Spotify Streams' : (settings.lang === 'es' ? 'Año de lanzamiento' : 'Release Year');
      syncBackButton($('#duelBack'), Boolean(ds.hubSlot));
      if ($('#duelTabs')) {
        $('#duelTabs').hidden = Boolean(ds.hubSlot);
        $('#duelTabs').querySelectorAll('[data-duel]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.duel === ds.kind));
          if (b.dataset.duel === 'streams') b.disabled = getDuelPool('streams').length < 2;
        });
      }
      $('#duelTagA').textContent = isStreams ? (I18N ? tr('duelKnownStreams') : 'Known streams') : (I18N ? tr('duelReleased') : 'Released');
      $('#duelPrompt').innerHTML = isStreams
        ? (I18N ? tr('duelPromptStreams') : 'Does the challenger have <b>more</b> or <b>fewer</b> Spotify streams?')
        : (I18N ? tr('duelPromptYear') : 'Guess if the challenger came out <b>earlier</b> or <b>later</b>.');
      $('#duelLaterLbl').textContent = isStreams ? (I18N ? tr('duelHigher') : '\u25B2 Higher') : (I18N ? tr('duelLater') : '\u25B2 Later');
      $('#duelEarlierLbl').textContent = isStreams ? (I18N ? tr('duelLower') : '\u25BC Lower') : (I18N ? tr('duelEarlier') : '\u25BC Earlier');
      $('#duelLaterSub').textContent = isStreams
        ? (I18N ? tr('duelMoreThan', { v: mA.main }) : ('More than ' + mA.main))
        : (I18N ? tr('duelAfter', { v: mA.main }) : ('After ' + mA.main));
      $('#duelEarlierSub').textContent = isStreams
        ? (I18N ? tr('duelFewerThan', { v: mA.main }) : ('Fewer than ' + mA.main))
        : (I18N ? tr('duelBefore', { v: mA.main }) : ('Before ' + mA.main));
    }

    function syncDuelTarget() {
      const el = $('#duelTarget');
      if (!el) return;
      if (!ds.challenge || ds.hubSlot) {
        el.hidden = true;
        if (el.dataset) delete el.dataset.passed;
        return;
      }
      const target = ds.challenge.score;
      const passed = ds.score > target;
      el.hidden = false;
      if (el.dataset) el.dataset.passed = passed ? '1' : '0';
      el.textContent = passed
        ? (I18N ? tr('duelBeat', { n: target }) : ('Beat ' + target + '!'))
        : (I18N ? tr('duelTarget', { n: target }) : ('Target ' + target));
    }

    syncDuelLang = () => {
      if ($('#duel') && !$('#duel').hidden && ds.a) {
        syncDuelChrome(ds.a);
        if (ds.hubSlot) {
          $('#duelScore').textContent = (settings.lang === 'es' ? 'Ronda ' : 'Round ') + ((ds.hubPlayed || 0) + 1) + '/' + (ds.hubTotal || 5) + ' · ' + (ds.score * 20) + ' pts';
          $('#duelBest').hidden = true;
        } else {
          $('#duelScore').textContent = I18N ? tr('duelScore', { n: ds.score }) : ('Score ' + ds.score);
          $('#duelBest').textContent = I18N ? tr('duelBest', { n: ds.best }) : ('Best ' + ds.best);
          $('#duelBest').hidden = false;
        }
        syncDuelTarget();
      }
    };

    function renderDuelPair() {
      const { a, b } = ds;
      const mA = Duel.formatMetric(a, ds.kind);
      syncDuelChrome(a);

      setSafeArt($('#duelArtA'), a.art, a.title + ' by ' + a.artist);
      $('#duelTitleA').textContent = a.title;
      $('#duelArtistA').textContent = a.artist;
      $('#duelYearA').textContent = mA.main;
      $('#duelSubA').textContent = mA.sub;
      $('#duelSubA').hidden = !mA.sub;

      setSafeArt($('#duelArtB'), b.art, b.title + ' by ' + b.artist);
      if (b && b.art) setAmbientArt(b.art);
      if (a && a.art) warmAmbientArt(a.art);
      $('#duelTitleB').textContent = b.title;
      $('#duelArtistB').textContent = b.artist;
      $('#duelYearB').textContent = '?';
      $('#duelYearB').className = 'duel-year duel-unknown';
      $('#duelSubB').textContent = '';
      $('#duelSubB').hidden = true;
      $('#duelB').className = 'duel-card duel-challenger';

      $('#duelLater').disabled = false;
      $('#duelEarlier').disabled = false;
      $('#duelScore').textContent = I18N ? tr('duelScore', { n: ds.score }) : ('Score ' + ds.score);
      $('#duelBest').hidden = ds.best <= 0;
      $('#duelBest').textContent = I18N ? tr('duelBest', { n: ds.best }) : ('Best ' + ds.best);
      syncDuelTarget();
      $('#duelStatus').textContent = '';
      $('#duelStatus').className = 'status duel-status';
      failedHoverSlug = '';
      const hovered = detectHoveredDuelSlot();
      if (hovered) lastMouseCard = hovered;
      if (hoverPlayEnabled && hovered && !ds.over && !$('#duel').hidden && manualPausedSlot !== hovered) {
        playDuelSlot(hovered, true);
      }
    }

    function openDuelSummary(opts = {}) {
      const endedEarly = Boolean(opts && opts.endedEarly);
      ds.over = true;
      ds.pendingNext = null;
      if (!ds.hubSlot && !ds.challenge && (ds.kind === 'streams' || ds.kind === 'year')) {
        duelFreeRuns[ds.kind] = null;
      }
      const curStats = LS.get('tl:duel:stats', {});
      LS.set('tl:duel:stats', {
        runs: (Number(curStats.runs) || 0) + 1,
        streamsBest: Math.max(Number(curStats.streamsBest) || 0, ds.kind === 'streams' ? ds.best : 0),
        yearBest: Math.max(Number(curStats.yearBest) || 0, ds.kind === 'year' ? ds.best : 0)
      });
      const isStreams = ds.kind === 'streams';
      const last = ds.history[ds.history.length - 1];
      const friendTarget = ds.challenge ? ds.challenge.score : null;
      const beatFriend = friendTarget !== null && ds.score > friendTarget;
      const tiedFriend = friendTarget !== null && ds.score === friendTarget;
      if (friendTarget !== null) {
        $('#duelVerdict').textContent = beatFriend
          ? (I18N ? tr('duelVerdictWon') : 'You won the duel!')
          : tiedFriend
          ? (I18N ? tr('duelVerdictTie') : 'Duel tied!')
          : (I18N ? tr('duelVerdictLost') : 'Friend wins this round');
        $('#duelVerdict').className = 'verdict ' + (beatFriend ? 'win' : tiedFriend ? '' : 'lose');
      } else {
        $('#duelVerdict').textContent = ds.score === 0
          ? (I18N ? tr('verdictZero') : 'Zero. Try again!')
          : ds.newBest
          ? (I18N ? tr('duelVerdictBest') : 'New personal best!')
          : ds.score >= 5
          ? (I18N ? tr('duelVerdictFire') : 'On fire!')
          : (I18N ? tr('duelVerdictGood') : 'Good run!');
        $('#duelVerdict').className = 'verdict ' + (ds.newBest || ds.score >= 3 ? 'win' : ds.score === 0 ? 'lose' : '');
      }
      $('#duelFinalScore').textContent = ds.score;
      $('#duelFinalBest').textContent = I18N ? tr('duelFinalBest', { n: ds.best }) : ('best ' + ds.best);
      const bm = last ? Duel.formatMetric(last.b, ds.kind).main : '';
      const am = last ? Duel.formatMetric(last.a, ds.kind).main : '';
      const metricNote = endedEarly
        ? (ds.score === 1
            ? (I18N ? tr('duelEndedEarlyNoteOne') : 'Ended cleanly after 1 round.')
            : (I18N ? tr('duelEndedEarlyNote', { n: ds.score }) : ('Ended cleanly after ' + ds.score + ' rounds.')))
        : last
        ? (isStreams
            ? (I18N
                ? tr(last.b.streams >= last.a.streams ? 'duelSummaryMore' : 'duelSummaryFewer', { b: last.b.title, bm, a: last.a.title, am })
                : (last.b.title + ' (' + bm + ') has ' + (last.b.streams >= last.a.streams ? 'more' : 'fewer') + ' Spotify streams than ' + last.a.title + ' (' + am + ').'))
            : (I18N
                ? tr(last.b.year > last.a.year ? 'duelSummaryAfter' : 'duelSummaryBefore', { b: last.b.title, bm, a: last.a.title, am })
                : (last.b.title + ' (' + bm + ') came out ' + (last.b.year > last.a.year ? 'after ' : 'before ') + last.a.title + ' (' + am + ').')))
        : '';
      const summaryCopy = friendTarget !== null
        ? (Duel.compareChallenge(friendTarget, ds.score) + ' (Friend: ' + friendTarget + ' · You: ' + ds.score + ').' + (metricNote ? ' ' + metricNote : ''))
        : metricNote;
      $('#duelSummaryNote').textContent = summaryCopy;
      const modeTag = $('#duelModeTag');
      if (modeTag) {
        if (modeTag.dataset) modeTag.dataset.mode = 'duel';
        const deckLbl = isStreams ? (I18N ? tr('duelTabStreams') : 'Spotify Streams') : (I18N ? tr('duelTabYear') : 'Release Year');
        modeTag.textContent = (friendTarget !== null ? (I18N ? tr('duelFriendPrefix') : 'Friend Duel · ') : 'Music Duel · ') + deckLbl;
      }
      stopSummaryPreview();
      const entries = ds.history.length ? [{ song: ds.history[0].a, won: true }, ...ds.history.map((h) => ({ song: h.b, won: h.won }))] : [];
      const duelList = $('#duelRunList');
      duelList.innerHTML = entries.map((e, i) => {
        const playKey = 'duel:' + i;
        summarySongs.set(playKey, e.song);
        return renderShelfCard({
          diff: 'duel',
          won: e.won,
          art: e.song.art || '',
          lvl: i === 0 ? (I18N ? tr('duelStartLbl') : 'Start') : (I18N ? tr('duelRoundNum', { n: i }) : ('Round ' + i)),
          playKey,
          badge: Duel.formatMetric(e.song, ds.kind).main,
          title: e.song.title,
          artist: e.song.artist,
        });
      }).join('');
      applyShelfAttrs(duelList, entries.length);
      const fanArts = [
        ...entries.filter((e) => e.won && e.song.art).reverse().map((e) => e.song.art),
        ...entries.filter((e) => e.song.art).map((e) => e.song.art),
      ];
      renderRunFan($('#duelFan'), fanArts);
      const bgr = $('#artBgDuel');
      if (bgr) {
        fanArts.forEach((u) => warmAmbientArt(u));
        if (fanArts[0]) { bgr.style.backgroundImage = 'url("' + fanArts[0] + '")'; bgr.classList.add('on'); setAmbientArt(fanArts[0]); }
        else { bgr.classList.remove('on'); clearAmbientArt(); }
      }
      const duelNudge = $('#duelDailyNudge');
      if (duelNudge) {
        const dailyUI = typeof window !== 'undefined' ? window.TuneUpDailyUI : null;
        const showNudge = Boolean(!ds.hubSlot && !ds.challenge && dailyUI && typeof dailyUI.isTodayDone === 'function' && !dailyUI.isTodayDone());
        duelNudge.hidden = !showNudge;
        if (showNudge) {
          const isEs = settings.lang === 'es';
          if ($('#duelDailyNudgeTxt')) $('#duelDailyNudgeTxt').textContent = isEs ? 'El Desafío Diario de hoy (3 juegos) está listo' : "Today's Daily Challenge (3 games) is ready";
          if ($('#duelDailyNudgeCta')) $('#duelDailyNudgeCta').textContent = isEs ? 'Girar Diario →' : 'Spin Daily →';
          duelNudge.onclick = () => {
            closeAll();
            stopDuel();
            dailyUI.showDailyHub();
          };
        }
      }
      open($('#duelModal'));
      syncBadges(true);
      if (beatFriend || (friendTarget === null && ds.newBest && ds.score > 0)) confetti('#duelConfetti', 'win');
    }

    function guessDuel(direction) {
      if (ds.busy || ds.over || !ds.a || !ds.b) return;
      if (typeof unlockSfx === 'function') unlockSfx();
      ds.busy = true;
      $('#duelLater').disabled = true;
      $('#duelEarlier').disabled = true;
      const choice = ds.kind === 'streams'
        ? (direction === 'hi' ? 'higher' : 'lower')
        : (direction === 'hi' ? 'later' : 'earlier');
      const res = Duel.evaluate(ds.a, ds.b, choice, ds.kind);
      const mB = Duel.formatMetric(ds.b, ds.kind);
      $('#duelYearB').textContent = mB.main;
      $('#duelYearB').className = 'duel-year';
      $('#duelSubB').textContent = mB.sub;
      $('#duelSubB').hidden = !mB.sub;
      $('#duelB').className = 'duel-card duel-challenger ' + (res.won ? 'ok' : 'no');
      ds.history.push({ a: ds.a, b: ds.b, pick: choice, won: res.won });

      const pool = getDuelPool(ds.kind);
      if (res.won) {
        playSfx('win');
        ds.score++;
        if (!ds.hubSlot && ds.score > ds.best) {
          ds.best = ds.score;
          ds.newBest = true;
          LS.set(DUEL_BEST_KEYS[ds.kind] || DUEL_BEST_KEYS.year, ds.best);
        }
        if (!ds.hubSlot && !ds.challenge) {
          const nextPreview = Duel.pickNext(pool, ds.b, ds.seen, ds.score, ds.kind);
          if (nextPreview) {
            const nextSeen = new Set(ds.seen);
            nextSeen.add(nextPreview.slug);
            ds.pendingNext = nextPreview;
            setTimeout(() => { resolve(nextPreview).catch(() => {}); if (nextPreview.art) warmAmbientArt(nextPreview.art); }, 140);
            duelFreeRuns[ds.kind] = {
              kind: ds.kind,
              a: ds.b,
              b: nextPreview,
              score: ds.score,
              best: ds.best,
              newBest: ds.newBest,
              seen: nextSeen,
              history: ds.history.slice()
            };
          } else {
            ds.pendingNext = null;
            duelFreeRuns[ds.kind] = null;
          }
        }
        if (ds.hubSlot) {
          $('#duelScore').textContent = (settings.lang === 'es' ? 'Ronda ' : 'Round ') + ((ds.hubPlayed || 0) + 1) + '/' + (ds.hubTotal || 5) + ' · ' + (ds.score * 20) + ' pts';
          $('#duelBest').hidden = true;
        } else {
          $('#duelScore').textContent = I18N ? tr('duelScore', { n: ds.score }) : ('Score ' + ds.score);
          $('#duelBest').hidden = false;
          $('#duelBest').textContent = I18N ? tr('duelBest', { n: ds.best }) : ('Best ' + ds.best);
        }
        syncDuelTarget();
        triggerUiFx($('#duelB'), 'is-fx-win', 620);
        spawnUiSparks($('#duelB'), ['#25e07d', '#58ffad', '#ffd06b', '#fde047']);
        triggerUiFx($('#duelScore'), 'is-bump', 500);
        popUiFloat($('#duelScore'), ds.hubSlot ? '+20' : '+1', 'win');
        $('#duelStatus').textContent = ds.kind === 'streams'
          ? (I18N ? tr('duelCorrectStreams', { v: mB.sub }) : ('Correct! ' + mB.sub + '.'))
          : (I18N ? tr('duelCorrectYear', { y: ds.b.year }) : ('Correct! Released in ' + ds.b.year + '.'));
        $('#duelStatus').className = 'status duel-status';
      } else {
        ds.pendingNext = null;
        if (!ds.hubSlot && !ds.challenge && (ds.kind === 'streams' || ds.kind === 'year')) {
          duelFreeRuns[ds.kind] = null;
        }
        playSfx('wrong');
        triggerUiFx($('#duelB'), 'is-fx-wrong', 520);
        triggerUiFx($('#duelScore'), 'is-fx-wrong', 480);
        $('#duelStatus').textContent = ds.kind === 'streams'
          ? (I18N ? tr('duelMissedStreams', { v: mB.sub }) : ('Missed — ' + mB.sub + '.'))
          : (I18N ? tr('duelMissedYear', { y: ds.b.year }) : ('Missed — released in ' + ds.b.year + '.'));
        $('#duelStatus').className = 'status duel-status err';
      }

      // Pre-lock next Daily Hub pair so leaving via Back to Daily mid-900ms cannot reset or replay a round
      if (ds.hubSlot && ds.hubOnDone) {
        const nextPlayed = (ds.hubPlayed || 0) + 1;
        const hk = hubDuelKey(ds.hubSlot);
        if (nextPlayed < (ds.hubTotal || 5)) {
          const nextQIdx = ds.qIndex < ds.queue.length ? ds.qIndex + 1 : ds.qIndex;
          const nextHubB = (ds.qIndex < ds.queue.length ? ds.queue[ds.qIndex] : null) || Duel.pickNext(pool, ds.b, ds.seen, ds.score, ds.kind);
          if (nextHubB) {
            const nextSeen = new Set(ds.seen);
            nextSeen.add(nextHubB.slug);
            ds.pendingNext = nextHubB;
            duelHubRuns[hk] = {
              kind: ds.kind,
              a: ds.b,
              b: nextHubB,
              score: ds.score,
              seen: nextSeen,
              history: ds.history.slice(),
              queue: ds.queue.slice(),
              qIndex: nextQIdx,
              hubTotal: ds.hubTotal,
              hubPlayed: nextPlayed
            };
          }
        }
      }

      const myEpoch = ++duelEpoch;
      clearTimeout(duelTimer);
      duelTimer = setTimeout(() => {
        if (myEpoch !== duelEpoch || $('#duel').hidden) return;
        stopDuelAudio();
        if (ds.hubSlot && ds.hubOnDone) {
          const hk = hubDuelKey(ds.hubSlot);
          ds.hubPlayed = (ds.hubPlayed || 0) + 1;
          if (ds.hubPlayed >= (ds.hubTotal || 5)) {
            ds.busy = false;
            ds.over = true;
            ds.pendingNext = null;
            delete duelHubRuns[hk];
            const Hub = window.TuneUpDailyHub;
            const total = ds.hubTotal || 5;
            const pts = Hub ? Hub.scorePairs(ds.score, total) : Math.round((ds.score / total) * 100);
            const sum = settings.lang === 'es' ? (ds.score + '/' + total + ' correctas') : (ds.score + '/' + total + ' correct');
            const deckLbl = ds.kind === 'streams' ? 'Spotify Streams' : (settings.lang === 'es' ? 'Año de lanzamiento' : 'Release Year');
            const cb = ds.hubOnDone;
            ds.hubSlot = null;
            ds.hubOnDone = null;
            cb({ score: pts, won: ds.score >= 3, shortSummary: sum, detail: sum + ' · ' + deckLbl });
            return;
          }
          const prevB = ds.b;
          const nextB = (ds.qIndex < ds.queue.length ? ds.queue[ds.qIndex++] : null) || ds.pendingNext || Duel.pickNext(pool, prevB, ds.seen, ds.score, ds.kind);
          ds.pendingNext = null;
          if (!nextB) {
            ds.busy = false;
            delete duelHubRuns[hk];
            const cb = ds.hubOnDone;
            const total = ds.hubTotal || 5;
            const pts = Math.round((ds.score / total) * 100);
            ds.hubSlot = null; ds.hubOnDone = null;
            cb({ score: pts, won: ds.score >= 3, shortSummary: ds.score + '/' + total, detail: ds.score + '/' + total });
            return;
          }
          ds.a = prevB;
          ds.b = nextB;
          ds.seen.add(nextB.slug);
          ds.busy = false;
          manualPausedSlot = null;
          saveDuelHubRun();
          renderDuelPair();
          if ($('#duelScore')) $('#duelScore').textContent = (settings.lang === 'es' ? 'Ronda ' : 'Round ') + (ds.hubPlayed + 1) + '/' + (ds.hubTotal || 5) + ' · ' + (ds.score * 20) + ' pts';
          if ($('#duelBest')) $('#duelBest').hidden = true;
          return;
        }
        if (!res.won) {
          ds.busy = false;
          openDuelSummary();
          return;
        }
        const prevB = ds.b;
        const queuedNext = (ds.challenge && ds.qIndex < ds.queue.length) ? ds.queue[ds.qIndex++] : null;
        const nextB = queuedNext || ds.pendingNext || Duel.pickNext(pool, prevB, ds.seen, ds.score, ds.kind);
        ds.pendingNext = null;
        if (!nextB) {
          ds.busy = false;
          openDuelSummary();
          return;
        }
        ds.a = prevB;
        ds.b = nextB;
        ds.seen.add(nextB.slug);
        ds.busy = false;
        manualPausedSlot = null;
        saveDuelFreeRun();
        renderDuelPair();
      }, 900);
    }

    function startDuel(kind, incoming, hubOpts, duelOpts) {
      if (!ds.busy) saveDuelFreeRun();
      closeAll();
      stopAudio();
      stopDuel();
      duelPos.clear();
      const target = incoming ? incoming.kind : ((kind === 'streams' || kind === 'year') ? kind : ds.kind);
      const resolvedKind = (target === 'streams' && getDuelPool('streams').length >= 2) ? 'streams' : 'year';
      const pool = getDuelPool(resolvedKind);
      if (!pool || pool.length < 2) { toast(I18N ? tr('toastDuelNotEnough') : 'Not enough songs for Music Duel.'); return false; }

      const forceNew = Boolean(duelOpts && duelOpts.forceNew);
      if (!hubOpts && !incoming && forceNew) duelFreeRuns[resolvedKind] = null;
      const savedRun = (!hubOpts && !incoming && !forceNew) ? duelFreeRuns[resolvedKind] : null;

      let first = null, second = null, queue = [], qIndex = 0;
      let seen = new Set(), score = 0, best = readBest(resolvedKind), newBest = false, historyArr = [];
      let hubTotalInit = 0, hubPlayedInit = 0;
      if (hubOpts && hubOpts.resume && hubOpts.resume.a && hubOpts.resume.b) {
        const resHub = hubOpts.resume;
        queue = resHub.queue ? resHub.queue.slice() : [];
        first = resHub.a;
        second = resHub.b;
        qIndex = resHub.qIndex || 2;
        seen = new Set(resHub.seen);
        score = resHub.score || 0;
        historyArr = resHub.history ? resHub.history.slice() : [];
        hubTotalInit = resHub.hubTotal || Math.min(5, Math.max(1, queue.length - 1));
        hubPlayedInit = resHub.hubPlayed || 0;
      } else if (hubOpts && Array.isArray(hubOpts.queue) && hubOpts.queue.length >= 2) {
        queue = hubOpts.queue.slice();
        first = queue[0];
        second = queue[1];
        qIndex = 2;
        hubTotalInit = Math.min(5, queue.length - 1);
        for (const s of queue) seen.add(s.slug);
      } else if (incoming) {
        const byTid = new Map();
        for (const s of pool) {
          if (s && s.trackId && !byTid.has(Number(s.trackId))) byTid.set(Number(s.trackId), s);
        }
        queue = (incoming.ids || []).map((id) => byTid.get(Number(id))).filter(Boolean);
        if (queue.length < 2) return false;
        first = queue[0];
        second = queue[1];
        qIndex = 2;
        for (const s of queue) seen.add(s.slug);
      } else if (savedRun && savedRun.a && savedRun.b) {
        if (location.hash.startsWith('#duel=')) history.replaceState(null, '', location.pathname + location.search);
        first = savedRun.a;
        second = savedRun.b;
        score = savedRun.score || 0;
        best = Math.max(savedRun.best || 0, readBest(resolvedKind));
        newBest = !!savedRun.newBest;
        seen = new Set(savedRun.seen);
        historyArr = savedRun.history ? savedRun.history.slice() : [];
      } else {
        if (location.hash.startsWith('#duel=')) history.replaceState(null, '', location.pathname + location.search);
        first = Duel.pickFirst(pool, resolvedKind);
        if (first) seen.add(first.slug);
        second = Duel.pickNext(pool, first, seen, 0, resolvedKind);
        if (!first || !second) { toast(I18N ? tr('toastDuelFailed') : 'Could not start Music Duel.'); return false; }
        seen.add(second.slug);
      }

      ds.kind = resolvedKind;
      ds.a = first;
      ds.b = second;
      ds.score = score;
      ds.best = best;
      ds.newBest = newBest;
      ds.seen = seen;
      ds.history = historyArr;
      ds.busy = false;
      ds.over = false;
      ds.pendingNext = null;
      ds.challenge = hubOpts ? null : (incoming || null);
      ds.queue = queue;
      ds.qIndex = qIndex;
      ds.hubSlot = hubOpts ? hubOpts.slot : null;
      ds.hubOnDone = hubOpts ? hubOpts.onDone : null;
      ds.hubTotal = hubOpts ? hubTotalInit : 0;
      ds.hubPlayed = hubOpts ? hubPlayedInit : 0;
      if (ds.hubSlot) saveDuelHubRun();
      else saveDuelFreeRun();

      const wasInDuel = !$('#duel').hidden;
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = true;
      $('#game').hidden = true;
      if ($('#dailyHub')) $('#dailyHub').hidden = true;
      if ($('#miniGame')) $('#miniGame').hidden = true;
      if ($('#partyGame')) {
        $('#partyGame').hidden = true;
        if (typeof window !== 'undefined' && window.TuneUpParty && typeof window.TuneUpParty.onHide === 'function') {
          window.TuneUpParty.onHide();
        }
      }
      document.body.dataset.diff = 'duel';
      $('#duel').hidden = false;
      dockVolume('#duelVolSlot');
      if (ds.hubSlot) {
        syncRoute('daily', { title: 'Daily Challenge — TuneUp', replace: true });
      } else if (ds.challenge) {
        if (typeof document !== 'undefined') document.title = 'Friend Duel — TuneUp';
      } else {
        syncRoute('duel', {
          query: ds.kind === 'year' ? 'deck=year' : '',
          title: ds.kind === 'year'
            ? 'Music Duel · Release Year — Higher or Lower | TuneUp'
            : 'Music Duel — Higher or Lower Spotify Streams & Release Year | TuneUp',
          replace: wasInDuel
        });
      }
      renderDuelPair();
      if (ds.hubSlot) {
        if ($('#duelScore')) $('#duelScore').textContent = (settings.lang === 'es' ? 'Ronda ' : 'Round ') + ((ds.hubPlayed || 0) + 1) + '/' + ds.hubTotal + ' · ' + (ds.score * 20) + ' pts';
        if ($('#duelBest')) $('#duelBest').hidden = true;
      } else {
        if ($('#duelBest')) $('#duelBest').hidden = false;
      }
      trackActivity(ds.hubSlot ? 'duel_hub_start' : (incoming ? 'duel_challenge_start' : 'duel_start'), { mode: 'duel' });
      return true;
    }

    const ensureDuelReady = () => Promise.all([ensureSongsLoaded(), ensureDuelDataLoaded()]);
    launchDuelChallenge = (incoming) => ensureDuelReady().then(() => startDuel(incoming && incoming.kind, incoming));
    launchDuelMode = (deck) => ensureDuelReady().then(() => startDuel(deck || ds.kind));
    launchDailyDuelForHub = (slot, onDone) => ensureDuelReady().then(() => {
      const parked = duelHubRuns[hubDuelKey(slot)];
      if (parked && parked.a && parked.b) {
        return startDuel(parked.kind, null, { slot, onDone, queue: parked.queue, resume: parked });
      }
      const Hub = window.TuneUpDailyHub;
      const deckKind = (Hub && (Hub.hash(slot.seed) % 2 === 0)) ? 'streams' : 'year';
      const pool = getDuelPool(deckKind);
      if (!pool || pool.length < 6) {
        if (onDone) onDone({ score: 0, won: false, shortSummary: 'Unavailable', detail: 'Unavailable' });
        return false;
      }
      // Build deterministic 6-song queue (5 valid pairs) from slot.seed
      const rand = Hub ? Hub.rng(Hub.hash(slot.seed + ':duel')) : Math.random;
      const topPool = pool.filter((s) => s.tier <= 2);
      const src = topPool.length >= 20 ? topPool : pool;
      const queue = [];
      const used = new Set();
      let cur = src[Math.floor(rand() * src.length)];
      queue.push(cur);
      used.add(cur.slug);
      for (let step = 0; step < 5; step++) {
        let best = null;
        for (let tries = 0; tries < 80; tries++) {
          const cand = src[Math.floor(rand() * src.length)];
          if (!cand || used.has(cand.slug) || cand.artist === cur.artist) continue;
          if (deckKind === 'year' && cand.year === cur.year) continue;
          if (deckKind === 'streams' && Math.abs((cand.streams || 0) - (cur.streams || 0)) < 150000000) continue;
          best = cand;
          break;
        }
        if (!best) best = Duel.pickNext(pool, cur, used, step, deckKind);
        if (!best) break;
        queue.push(best);
        used.add(best.slug);
        cur = best;
      }
      if (queue.length < 2) return false;
      return startDuel(deckKind, null, { slot, onDone, queue });
    });

    $('#openDuel').onclick = () => ensureDuelReady().then(() => startDuel(ds.kind));
    if ($('#duelTabs')) {
      $('#duelTabs').addEventListener('click', (e) => {
        const b = e.target.closest('[data-duel]');
        if (b && !b.disabled && !ds.hubSlot && !ds.busy && b.dataset.duel !== ds.kind) startDuel(b.dataset.duel);
      });
    }
    if ($('#duelHoverToggle')) {
      syncHoverToggle();
      $('#duelHoverToggle').onclick = () => {
        settings.hover = !settings.hover;
        LS.set(SET_KEYS.hover, settings.hover);
        syncDuelHover();
        if (typeof renderSettings === 'function') renderSettings();
        toast(I18N ? tr(settings.hover ? 'toastHoverOn' : 'toastHoverOffHint') : (settings.hover ? 'Hover play on' : 'Hover play off — click ▶ to listen'));
      };
    }
    $('#duelBack').onclick = () => {
      if (ds.hubSlot && window.TuneUpDailyUI) {
        if (!ds.busy) saveDuelHubRun();
        ds.hubSlot = null;
        ds.hubOnDone = null;
        closeAll();
        stopDuel();
        window.TuneUpDailyUI.showDailyHub({ keepDay: true });
        return;
      }
      if (!ds.challenge && !ds.over && !ds.busy && ds.history.length >= 1 && $('#leaveRunModal')) {
        openLeaveModal({
          title: I18N ? tr('leaveDuelTitle') : 'Leave this duel?',
          summary: I18N ? tr('leaveDuelSummary', { score: ds.score, best: ds.best }) : ('Score ' + ds.score + ' · Best ' + ds.best),
          canFinish: true,
          onFinish: () => {
            stopDuelAudio();
            closeAll();
            openDuelSummary({ endedEarly: true });
          },
          onExit: () => {
            if (!ds.busy) saveDuelFreeRun();
            closeAll();
            UI.lobby();
          }
        });
        return;
      }
      if (!ds.busy) saveDuelFreeRun();
      closeAll();
      UI.lobby();
    };
    $('#duelPlayA').onclick = () => toggleDuelPreview('a');
    $('#duelPlayB').onclick = () => toggleDuelPreview('b');
    if ($('#duel')) {
      $('#duel').addEventListener('pointermove', (e) => {
        if (e.pointerType === 'mouse') { lastMouseX = e.clientX; lastMouseY = e.clientY; }
      }, { passive: true });
    }
    for (const [slot, card] of [['a', $('#duelA')], ['b', $('#duelB')]]) {
      if (!card) continue;
      const triggerHoverPlay = (e) => {
        if (e.pointerType !== 'mouse' || ds.over || $('#duel').hidden) return;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        lastMouseCard = slot;
        if (!hoverPlayEnabled || manualPausedSlot === slot) return;
        if (ds.busy || activeSlot === slot) return;
        const curSong = slot === 'a' ? ds.a : ds.b;
        if (curSong && failedHoverSlug && failedHoverSlug === curSong.slug) return;
        playDuelSlot(slot, true);
      };
      card.addEventListener('pointerenter', triggerHoverPlay);
      card.addEventListener('pointermove', triggerHoverPlay, { passive: true });
      card.addEventListener('pointerleave', (e) => {
        if (e.pointerType !== 'mouse') return;
        lastMouseX = e.clientX;
        lastMouseY = e.clientY;
        // Ignore Chromium's spurious pointerleave fired when disabling a button inside the card under the cursor
        if (ds.busy && isPointInEl(card, e.clientX, e.clientY)) return;
        if (lastMouseCard === slot) lastMouseCard = null;
        manualPausedSlot = null;
        failedHoverSlug = '';
        if (hoverPlayEnabled && activeSlot === slot) {
          duelAudioEpoch++;
          activeSlot = null;
          pauseSlot(slot);
        }
      });
    }
    $('#duelLater').onclick = () => guessDuel('hi');
    $('#duelEarlier').onclick = () => guessDuel('lo');
    $('#duelAgain').onclick = () => startDuel(ds.kind, null, null, { forceNew: true });
    $('#duelShare').onclick = () => {
      const ids = ds.history.length
        ? [ds.history[0].a, ...ds.history.map((h) => h.b)].map((s) => s && s.trackId).filter(Boolean).slice(0, 25)
        : [];
      const challengeUrl = ids.length >= 2
        ? Duel.createChallenge(siteUrl(), { kind: ds.kind, score: ds.score, ids })
        : (siteUrl() + 'duel');
      salin(challengeUrl, 'duel_copy', 'duel');
    };
    if ($('#duelCardBtn')) {
      $('#duelCardBtn').onclick = () => {
        const ids = ds.history.length
          ? [ds.history[0].a, ...ds.history.map((h) => h.b)].map((s) => s && s.trackId).filter(Boolean).slice(0, 25)
          : [];
        const challengeUrl = ids.length >= 2
          ? Duel.createChallenge(siteUrl(), { kind: ds.kind, score: ds.score, ids })
          : (siteUrl() + 'duel');
        shareScoreCard({
          kind: 'duel',
          deck: ds.kind,
          score: ds.score,
          best: ds.best,
          verdict: ($('#duelVerdict') && $('#duelVerdict').textContent) || 'Duel Complete',
          history: ds.history,
          url: siteUrl() + 'duel',
          shareText: 'TuneUp Music Duel · Streak ' + ds.score + '\n' + challengeUrl
        });
      };
    }
    $('#duelMenu').onclick = () => { closeAll(); UI.lobby(); $('#openDuel').focus(); };
  })();

  (() => {
    const AD = window.ArtistDetective;
    if (!AD || !$('#artistGame') || !$('#openArtistGame')) return;
    let roster = null, byId = null;
    onCatalogHydrate.push(() => { roster = null; byId = null; });
    function ensureRoster() {
      if (!roster || !roster.length) {
        roster = AD.buildRoster(ALL, window.DUEL_STREAMS_V1);
        byId = new Map(roster.map((a) => [a.id, a]));
      }
      return roster;
    }
    const seenFree = new Set();
    const AG_HINT1_AFTER = AD.HINT1_AFTER || 5;
    const AG_HINT2_AFTER = AD.HINT2_AFTER || 7;
    let agAudio = null, agAudioKind = '', agAudioEpoch = 0;

    const ag = {
      mode: 'daily',
      day: '',
      target: null,
      preloadedSlug: '',
      preloadedUrl: '',
      playingSlug: '',
      pausedAt: 0,
      guesses: [],
      done: false,
      won: false,
      hints: [],
      challenge: null,
      sel: -1,
      matches: []
    };

    let artistFreeRun = null;
    const artistHubRuns = Object.create(null);
    const hubArtistKey = (slot) => (slot ? (slot.seed + (slot.isArchive ? ':arch' : '')) : '');
    clearArtistFreeRun = () => {
      artistFreeRun = null;
      for (const k in artistHubRuns) delete artistHubRuns[k];
    };
    function syncArtistFreeRun() {
      if (ag.hubSlot && ag.target) {
        artistHubRuns[hubArtistKey(ag.hubSlot)] = {
          target: ag.target,
          guesses: ag.guesses.slice(),
          hints: ag.hints.slice(),
          done: ag.done,
          won: ag.won
        };
        return;
      }
      if (ag.mode === 'free' && !ag.challenge && !ag.hubSlot && ag.target) {
        artistFreeRun = ag.done
          ? null
          : { target: ag.target, guesses: ag.guesses.slice(), hints: ag.hints.slice() };
      }
    }

    function saveDailyArtistState() {
      syncArtistFreeRun();
      if (ag.mode !== 'daily' || !ag.day || !ag.target) return;
      LS.set(artistDailyKey(ag.day), {
        day: ag.day,
        targetId: ag.target.id,
        guessIds: ag.guesses.map((g) => g.id),
        hints: ag.hints,
        done: ag.done,
        won: ag.won
      });
    }

    function ensureAgAudio() {
      if (agAudio || typeof Audio !== 'function') return agAudio;
      agAudio = new Audio();
      agAudio.preload = 'auto';
      agAudio.addEventListener('ended', () => {
        ag.pausedAt = 0;
        if (agAudio) {
          try { agAudio.currentTime = 0; } catch (e) {}
        }
        stopArtistAudio();
      });
      agAudio.addEventListener('pause', () => {
        if (agAudioKind && !agAudio.ended) stopArtistAudio();
      });
      agAudio.addEventListener('error', () => {
        if (agAudioKind) {
          stopArtistAudio();
          toast(I18N ? tr('toastAudioUnavailable') : 'Audio preview unavailable right now.');
        }
      });
      return agAudio;
    }

    function preloadTargetHit(target) {
      ag.preloadedSlug = '';
      ag.preloadedUrl = '';
      ag.playingSlug = '';
      ag.pausedAt = 0;
      if (!target || !target.topSong) return;
      const song = target.topSong;
      const myEpoch = agAudioEpoch;
      resolve(song).then((meta) => {
        if (myEpoch !== agAudioEpoch || !ag.target || ag.target.id !== target.id || !meta || !meta.preview) return;
        ag.preloadedSlug = song.slug;
        ag.preloadedUrl = meta.preview;
        const a = ensureAgAudio();
        if (a && !agAudioKind) {
          a.src = meta.preview;
          a.load();
        }
      }).catch(() => {});
    }

    function syncAudioBtns() {
      const art = $('#agResultArt');
      if (art) {
        const playingHit = agAudioKind === 'hit' && agAudio && !agAudio.paused;
        art.dataset.playing = playingHit ? '1' : '0';
      }
    }

    function syncAgHints() {
      const btn = $('#agHintBtn');
      const lbl = $('#agHintLbl');
      const box = $('#agHintBox');
      const count = ag.hints.length;
      if (btn) {
        btn.hidden = ag.done || !ag.target;
        if (count >= 2) {
          btn.disabled = true;
          if (lbl) lbl.textContent = I18N ? tr('hintsUsedAll') : '2/2 hints used';
          btn.setAttribute('aria-label', 'All 2 hints revealed');
        } else {
          const need = count === 0 ? AG_HINT1_AFTER : AG_HINT2_AFTER;
          const left = Math.max(0, need - ag.guesses.length);
          btn.disabled = left > 0;
          if (lbl) {
            lbl.textContent = left > 0
              ? (count === 0 ? (I18N ? tr('hintIn', { n: left }) : ('Hint in ' + left)) : (I18N ? tr('hint2In', { n: left }) : ('Hint 2 in ' + left)))
              : (count === 0 ? (I18N ? tr('getHint1') : 'Get hint (1/2)') : (I18N ? tr('getHint2') : 'Name hint (2/2)'));
          }
          btn.setAttribute('aria-label', left > 0
            ? ('Hint ' + (count + 1) + ' unlocks in ' + left + (left === 1 ? ' guess' : ' guesses'))
            : (count === 0 ? 'Reveal 1 unmatched artist clue' : 'Reveal artist name initial and word count'));
        }
      }
      if (box) {
        if (ag.done || !count) {
          box.hidden = true;
          box.innerHTML = '';
        } else {
          box.hidden = false;
          box.innerHTML = ag.hints.map((h) =>
            '<span class="ag-hint-chip"><small>' + esc(h.label) + '</small><b>' + esc(h.value) + '</b></span>'
          ).join('');
        }
      }
    }

    function revealAgHint() {
      if (ag.done || !ag.target) return;
      const count = ag.hints.length;
      if (count >= 2) return;
      const need = count === 0 ? AG_HINT1_AFTER : AG_HINT2_AFTER;
      if (ag.guesses.length < need) return;
      const hint = count === 0 ? AD.pickClueHint(ag.guesses, ag.target) : AD.nameHint(ag.target);
      if (!hint) return;
      ag.hints.push(hint);
      saveDailyArtistState();
      if (typeof unlockSfx === 'function') unlockSfx();
      playSfx('near');
      syncAgHints();
      const hintBox = $('#agHintBox');
      if (hintBox && hintBox.lastElementChild) triggerUiFx(hintBox.lastElementChild, 'is-fx-pop', 480);
    }

    stopArtistAudio = () => {
      agAudioEpoch++;
      agAudioKind = '';
      if (agAudio) {
        if (Number.isFinite(agAudio.currentTime) && !agAudio.ended && agAudio.currentTime > 0.05) {
          ag.pausedAt = agAudio.currentTime;
        }
        try { agAudio.pause(); } catch (e) {}
      }
      syncAudioBtns();
      clearMediaSessionState('paused');
    };

    syncArtistVolume = () => {
      if (agAudio) agAudio.volume = S.muted ? 0 : S.vol;
    };

    stopArtistGame = () => {
      stopArtistAudio();
      ag.playingSlug = '';
      ag.pausedAt = 0;
      closeAgDD();
      if (ag.challenge) {
        ag.challenge = null;
        if (location.hash.startsWith('#artist=')) {
          history.replaceState(null, '', location.pathname + location.search);
        }
      }
      clearAmbientArt();
    };

    async function playArtistTrack(song, kind, isAuto = false) {
      if (!song || typeof Audio !== 'function') return;
      if (isAuto && !settings.autoplay) return;
      if (!isAuto && typeof unlockSfx === 'function') unlockSfx();
      if (!isAuto && agAudioKind === kind && agAudio && !agAudio.paused) {
        stopArtistAudio();
        return;
      }
      stopAudio();
      if (stopDuelAudio) stopDuelAudio();
      stopSummaryPreview();
      stopArtistAudio();

      const myEpoch = ++agAudioEpoch;
      agAudioKind = kind;

      try {
        let previewUrl = (ag.preloadedSlug === song.slug && ag.preloadedUrl) ? ag.preloadedUrl : '';
        if (!previewUrl) {
          const meta = await resolve(song);
          if (myEpoch !== agAudioEpoch || !meta || !meta.preview || $('#artistGame').hidden) {
            if (myEpoch === agAudioEpoch) stopArtistAudio();
            return;
          }
          previewUrl = meta.preview;
        }
        const a = ensureAgAudio();
        if (!a) return;
        a.volume = S.muted ? 0 : S.vol;
        const sameTrack = ag.playingSlug === song.slug && a.src === previewUrl;
        if (!sameTrack || isAuto) {
          ag.playingSlug = song.slug;
          ag.pausedAt = 0;
          if (a.src !== previewUrl) a.src = previewUrl;
          try { a.currentTime = 0; } catch (e) {}
        } else if (a.ended) {
          ag.pausedAt = 0;
          try { a.currentTime = 0; } catch (e) {}
        } else if (ag.pausedAt > 0.05 && Math.abs((a.currentTime || 0) - ag.pausedAt) > 0.25) {
          try { a.currentTime = ag.pausedAt; } catch (e) {}
        }
        await a.play();
        if (myEpoch !== agAudioEpoch || $('#artistGame').hidden) {
          stopArtistAudio();
          return;
        }
        syncAudioBtns();
        claimAudioFocus({
          title: song.title || 'TuneUp',
          artist: song.artist || 'Artist Detective',
          art: song.art || '',
          onPlay: () => playArtistTrack(song, kind, false),
          onPause: () => stopArtistAudio()
        });
      } catch (e) {
        if (myEpoch === agAudioEpoch) {
          stopArtistAudio();
          if (!isAuto) toast(I18N ? tr('toastAudioFailed') : 'Could not play audio preview.');
        }
      }
    }

    function recordArtistOutcome(won, tries = 0) {
      if (ag.hubSlot && ag.hubSlot.isArchive) return;
      const prev = artistStats();
      const current = ag.hubSlot ? prev.current : (won ? prev.current + 1 : 0);
      const best = Math.max(prev.best, current);
      const dist = prev.dist.slice();
      if (won && tries >= 1 && tries <= AD.MAX_TRIES) dist[tries - 1]++;
      else dist[AD.MAX_TRIES]++;
      LS.set('tl:artist:stats', {
        played: prev.played + 1,
        won: prev.won + (won ? 1 : 0),
        current,
        best,
        dist
      });
      if (!ag.hubSlot && ag.mode === 'daily' && !ag.challenge && ag.day) {
        submitDailyCommunity('artist', ag.day, won, won ? tries : 0);
      }
      if (!ag.hubSlot && ag.mode === 'daily' && won && ag.day) {
        const doneDays = LS.get('tl:artist:daily:completed', []);
        if (!doneDays.includes(ag.day)) {
          doneDays.push(ag.day);
          LS.set('tl:artist:daily:completed', doneDays);
        }
      }
      const agEarned = [];
      if (won && tries === 1) agEarned.push('artist1');
      if (won && tries >= 1 && tries <= 3) agEarned.push('detective');
      if (agEarned.length) unlockBadges(agEarned, true);
      syncBadges(true);
    }

    function renderAgBoard(animateNewest = false) {
      const st = artistStats();
      const dailyMeta = $('#agDailyMeta');
      if (dailyMeta) {
        if (ag.mode === 'daily' && !ag.challenge && ag.day) {
          dailyMeta.hidden = false;
          dailyMeta.textContent = I18N ? tr('agDailyMeta', { day: ag.day }) : ('Daily Artist · ' + ag.day);
        } else {
          dailyMeta.hidden = true;
          dailyMeta.textContent = '';
        }
      }

      const bestPill = $('#agBestPill');
      if (bestPill) {
        if (ag.mode === 'daily' && st.dailyStreak > 0) {
          bestPill.hidden = false;
          bestPill.textContent = I18N ? tr('agDailyStreakPill', { n: st.dailyStreak }) : ('Daily streak ' + st.dailyStreak);
        } else {
          bestPill.hidden = st.best <= 0;
          bestPill.textContent = I18N ? tr('agBestPill', { n: st.best }) : ('Best ' + st.best);
        }
      }
      const targetPill = $('#agTargetPill');
      if (targetPill) {
        if (!ag.challenge) {
          targetPill.hidden = true;
          if (targetPill.dataset) delete targetPill.dataset.passed;
        } else {
          targetPill.hidden = false;
          if (ag.challenge.won) {
            const passed = ag.won && ag.guesses.length < ag.challenge.tries;
            if (targetPill.dataset) targetPill.dataset.passed = passed ? '1' : '0';
            targetPill.textContent = passed
              ? ('Beat ' + ag.challenge.tries + '!')
              : ('Target ' + ag.challenge.tries + (ag.challenge.tries === 1 ? ' try' : ' tries'));
          } else {
            if (targetPill.dataset) targetPill.dataset.passed = ag.won ? '1' : '0';
            targetPill.textContent = ag.won ? 'Solved!' : 'Friend missed';
          }
        }
      }

      const triesPill = $('#agTriesPill');
      if (triesPill) {
        triesPill.textContent = ag.done
          ? (ag.won
            ? (I18N ? tr('agSolvedPill', { n: ag.guesses.length, max: AD.MAX_TRIES }) : ('Solved ' + ag.guesses.length + ' / ' + AD.MAX_TRIES))
            : (I18N ? tr('agMissedPill', { max: AD.MAX_TRIES }) : ('Missed · ' + AD.MAX_TRIES + ' / ' + AD.MAX_TRIES)))
          : (I18N ? tr('agGuessPill', { n: Math.min(AD.MAX_TRIES, ag.guesses.length + 1), max: AD.MAX_TRIES }) : ('Guess ' + Math.min(AD.MAX_TRIES, ag.guesses.length + 1) + ' / ' + AD.MAX_TRIES));
      }

      $('#agQ').disabled = ag.done;
      $('#agGiveUp').hidden = ag.done;
      const topCard = $('#artistGame .ag-top-card');
      if (topCard) topCard.hidden = ag.done;
      syncAudioBtns();
      syncAgHints();

      const banner = $('#agResultBanner');
      if (!ag.done) clearAmbientArt();
      if (banner && ag.target) {
        banner.hidden = !ag.done;
        if (ag.done) {
          banner.dataset.won = ag.won ? '1' : '0';
          setSafeArt($('#agResultArt'), ag.target.art, ag.target.name);
          if (ag.target.art) setAmbientArt(ag.target.art);
          const hUsed = ag.hints.length;
          if (ag.won) {
            $('#agVerdict').textContent = I18N
              ? (hUsed
                ? tr('agSolvedTryHint', { n: ag.guesses.length, unit: ag.guesses.length === 1 ? 'try' : 'tries', h: hUsed, hUnit: hUsed === 1 ? 'hint' : 'hints' })
                : (ag.guesses.length === 1 ? tr('agSolvedTry') : tr('agSolvedTries', { n: ag.guesses.length })))
              : ('Solved in ' + ag.guesses.length + (ag.guesses.length === 1 ? ' try' : ' tries') + (hUsed ? (' · ' + hUsed + (hUsed === 1 ? ' hint' : ' hints')) : '!'));
          } else {
            $('#agVerdict').textContent = I18N ? tr('agRevealed') : 'Mystery Artist Revealed';
          }
          $('#agAnswerName').textContent = ag.target.name;
          $('#agTopSongLabel').textContent = ag.target.topSong
            ? (I18N ? tr('agTopHit', { title: ag.target.topSong.title, country: ag.target.country, genre: ag.target.genre }) : (ag.target.topSong.title + ' · ' + ag.target.country + ' · ' + ag.target.genre))
            : (ag.target.country + ' · ' + ag.target.genre);
          const resTiles = $('#agResultTiles');
          if (resTiles) {
            const answerTiles = AD.compare(ag.target, ag.target);
            resTiles.innerHTML = answerTiles.map((t) =>
              '<div class="sp-tile ag-rev-tile' + (ag.won ? ' exact' : '') + '">' +
                '<small>' + esc(I18N ? tr('clue_' + t.key) : t.label) + '</small>' +
                '<b>' + esc(t.value) + '</b>' +
              '</div>'
            ).join('');
          }
          const noteEl = $('#agChallengeNote');
          if (noteEl) {
            if (ag.challenge) {
              noteEl.hidden = false;
              noteEl.textContent = AD.compareChallenge(ag.challenge.won, ag.challenge.tries, ag.won, ag.guesses.length);
            } else if (ag.mode === 'daily' && window.DailyGame && typeof window.DailyGame.remaining === 'function') {
              noteEl.hidden = false;
              const rem = window.DailyGame.remaining();
              noteEl.textContent = I18N ? tr('agDailyWait', { t: rem }) : ('Next Daily Artist in ' + rem);
            } else {
              noteEl.hidden = true;
              noteEl.textContent = '';
            }
          }
          const agComm = $('#agDailyCommunity');
          if (agComm) {
            if (ag.mode === 'daily' && !ag.challenge && ag.day) {
              ensureDailyCommunity('artist', ag.day, agComm, !!ag.won, ag.won ? ag.guesses.length : 0);
            } else {
              agComm.hidden = true;
              agComm.textContent = '';
            }
          }
          const nextBtn = $('#agNextBtn');
          if (nextBtn) {
            const nextLbl = (nextBtn.querySelector && nextBtn.querySelector('.lbl')) || nextBtn;
            nextLbl.textContent = ag.hubSlot
              ? (settings.lang === 'es' ? 'Continuar Diario →' : 'Continue Daily →')
              : (ag.mode === 'daily'
                ? (I18N ? tr('agPlayEndless') : 'Play Endless')
                : (I18N ? tr('nextArtist') : 'Next artist'));
          }
        }
      }

      syncBackButton($('#artistGameBack'), Boolean(ag.hubSlot));
      const board = $('#agBoard');
      if (!board) return;
      if (!ag.guesses.length) {
        board.innerHTML = '<div class="ag-empty">' + esc(I18N ? tr('agEmpty') : 'Guess any artist above to reveal Debut Year, Solo/Group Type, Gender, Genre, Country & Global Rank (#1–#530).') + '</div>';
        return;
      }
      board.innerHTML = ag.guesses.slice().reverse().map((g, revIdx) => {
        const num = ag.guesses.length - revIdx;
        const tiles = AD.compare(g, ag.target);
        const isWin = g.id === ag.target.id;
        const isNew = animateNewest && revIdx === 0;
        const fxCls = isNew
          ? (isWin || tiles.some((t) => t.status === 'exact')
            ? ' is-fx-clue-exact'
            : (tiles.some((t) => t.status === 'close') ? ' is-fx-clue-close' : ' is-fx-wrong'))
          : '';
        return '<article class="ag-guess-card' + (isWin ? ' is-winner' : '') + (isNew ? ' is-new' : '') + fxCls + '">' +
          '<div class="ag-guess-head">' +
            '<div class="ag-guess-who">' +
              '<img class="ag-guess-avatar" src="' + esc(g.art || '') + '" alt="" data-ap-name="' + esc(g.name) + '">' +
              '<span class="ag-guess-name">' + esc(g.name) + '</span>' +
            '</div>' +
            '<span class="ag-guess-num">' + esc(I18N ? tr('agGuessNum', { n: num }) : ('Guess #' + num)) + '</span>' +
          '</div>' +
          '<div class="ag-tiles">' +
            tiles.map((t, ti) =>
              '<div class="sp-tile ' + t.status + '"' + (isNew ? ' style="--ti:' + ti + '"' : '') + '>' +
                '<small>' + esc(I18N ? tr('clue_' + t.key) : t.label) + '</small>' +
                '<b>' + esc(t.value) + '</b>' +
              '</div>'
            ).join('') +
          '</div>' +
        '</article>';
      }).join('');
    }

    function closeAgDD() {
      const dd = $('#agDD');
      if (!dd) return;
      dd.scrollTop = 0;
      dd.hidden = true;
      dd.innerHTML = '';
      $('#agQ').setAttribute('aria-expanded', 'false');
      ag.sel = -1;
      ag.matches = [];
      if (document.activeElement !== $('#agQ')) setSearchingMode(false);
    }

    function openAgDD(query) {
      const qNorm = norm(query);
      const dd = $('#agDD');
      if (!qNorm || ag.done) { closeAgDD(); return; }
      const list = ensureRoster();
      const exact = list
        .filter((a) => a.hay.includes(qNorm))
        .sort((a, b) => {
          const aPre = a.hay.startsWith(qNorm) ? 0 : ((' ' + a.hay).includes(' ' + qNorm) ? 1 : 2);
          const bPre = b.hay.startsWith(qNorm) ? 0 : ((' ' + b.hay).includes(' ' + qNorm) ? 1 : 2);
          return (aPre - bPre) || (a.rank - b.rank);
        });
      let matches = exact;
      if (exact.length < 6 && qNorm.length >= 3) {
        const seenIds = new Set(exact.map((a) => a.id));
        const toks = qNorm.split(' ');
        const qCompact = qNorm.replace(/ /g, '');
        const fuzzy = [];
        for (let i = 0; i < list.length; i++) {
          const a = list[i];
          if (seenIds.has(a.id)) continue;
          const fScore = fuzzyMatchScore(toks, qCompact, a);
          if (fScore >= 0) fuzzy.push({ a, fScore });
        }
        fuzzy.sort((x, y) => (x.fScore - y.fScore) || (x.a.rank - y.a.rank));
        matches = exact.concat(fuzzy.map((x) => x.a));
      }
      matches = matches.slice(0, 10);
      ag.matches = matches;
      ag.sel = -1;
      dd.innerHTML = '';
      if (!matches.length) {
        const empty = el('div', 'dd-empty');
        empty.textContent = I18N ? tr('agNoMatch') : 'No matching artist in top 530 roster.';
        dd.appendChild(empty);
      } else {
        matches.forEach((a, idx) => {
          const tried = ag.guesses.some((g) => g.id === a.id);
          const b = el('button', 'dd-item' + (tried ? ' tried' : ''));
          b.type = 'button';
          b.disabled = tried;
          b.dataset.idx = String(idx);
          b.innerHTML =
            '<img class="ag-dd-art" src="' + esc(a.art || '') + '" alt="" data-ap-name="' + esc(a.name) + '">' +
            '<span class="dd-txt"><b>' + esc(a.name) + '</b><small>' + esc(a.country + ' · ' + a.type) + '</small></span>' +
            '<span class="ag-dd-meta">' + esc(a.genre) + '</span>';
          dd.appendChild(b);
        });
      }
      dd.hidden = false;
      dd.scrollTop = 0;
      $('#agQ').setAttribute('aria-expanded', 'true');
      if (document.activeElement === $('#agQ')) scrollSearchIntoView($('#agQ'));
    }

    function moveAgSel(dir) {
      const items = $('#agDD').querySelectorAll('.dd-item');
      if (!items.length) return;
      const len = items.length;
      for (let step = 1; step <= len; step++) {
        const idx = ((ag.sel < 0 ? (dir > 0 ? -1 : 0) : ag.sel) + dir * step + len) % len;
        if (!items[idx].disabled) {
          ag.sel = idx;
          break;
        }
        if (step === len) return;
      }
      items.forEach((elItem, idx) => elItem.classList.toggle('sel', idx === ag.sel));
      if (items[ag.sel] && typeof items[ag.sel].scrollIntoView === 'function') {
        items[ag.sel].scrollIntoView({ block: 'nearest' });
      }
    }

    function submitArtistGuess(artist) {
      if (!artist || ag.done || !ag.target) return;
      if (typeof unlockSfx === 'function') unlockSfx();
      if (ag.guesses.some((g) => g.id === artist.id)) {
        toast(I18N ? tr('toastAlreadyGuessed', { name: artist.name }) : ('Already guessed ' + artist.name));
        return;
      }
      ag.guesses.push(artist);
      $('#agQ').value = '';
      $('#agClear').hidden = true;
      if (isMobileSearchViewport() && $('#agQ') && typeof $('#agQ').blur === 'function') $('#agQ').blur();
      closeAgDD();

      if (artist.id === ag.target.id) {
        ag.done = true;
        ag.won = true;
        if ($('#agQ') && typeof $('#agQ').blur === 'function') $('#agQ').blur();
        playSfx('fanfare');
        recordArtistOutcome(true, ag.guesses.length);
        saveDailyArtistState();
        renderAgBoard(true);
        const banner = $('#agResultBanner');
        triggerUiFx(banner, 'is-fx-win', 660);
        spawnUiSparks(banner, ['#a855f7', '#d8b4fe', '#25e07d', '#58ffad', '#fde047']);
        triggerUiFx($('#agTriesPill'), 'is-bump', 520);
        if (ag.target.topSong) playArtistTrack(ag.target.topSong, 'hit', true);
        return;
      }
      if (ag.guesses.length >= AD.MAX_TRIES) {
        ag.done = true;
        ag.won = false;
        if ($('#agQ') && typeof $('#agQ').blur === 'function') $('#agQ').blur();
        playSfx('wrong');
        recordArtistOutcome(false, ag.guesses.length);
        saveDailyArtistState();
        renderAgBoard(true);
        triggerUiFx($('#agResultBanner'), 'is-fx-lose', 560);
        triggerUiFx($('#agTriesPill'), 'is-fx-wrong', 460);
        if (ag.target.topSong) playArtistTrack(ag.target.topSong, 'hit', true);
        return;
      }
      saveDailyArtistState();
      const clues = AD.compare(artist, ag.target);
      const exactCount = clues.filter((c) => c.status === 'exact').length;
      const closeCount = clues.filter((c) => c.status === 'close').length;
      const allMiss = exactCount === 0 && closeCount === 0;
      playSfx(allMiss ? 'wrong' : 'near');
      renderAgBoard(true);
      if (allMiss) {
        triggerUiFx($('#artistGame .ag-top-card'), 'is-fx-wrong', 480);
        triggerUiFx($('#agTriesPill'), 'is-fx-wrong', 460);
      } else {
        triggerUiFx($('#agTriesPill'), 'is-bump', 440);
      }
    }

    function giveUpArtist() {
      if (ag.done || !ag.target) return;
      if (typeof unlockSfx === 'function') unlockSfx();
      ag.done = true;
      ag.won = false;
      if ($('#agQ') && typeof $('#agQ').blur === 'function') $('#agQ').blur();
      playSfx('wrong');
      closeAgDD();
      recordArtistOutcome(false, ag.guesses.length);
      saveDailyArtistState();
      renderAgBoard(false);
      triggerUiFx($('#agResultBanner'), 'is-fx-lose', 560);
      triggerUiFx($('#agTriesPill'), 'is-fx-wrong', 460);
      if (ag.target.topSong) playArtistTrack(ag.target.topSong, 'hit', true);
    }

    function pickFreeTarget() {
      const list = ensureRoster();
      let pool = list.filter((a) => !seenFree.has(a.id));
      if (!pool.length) {
        seenFree.clear();
        pool = list;
      }
      const pick = pool[(Math.random() * pool.length) | 0] || list[0];
      if (pick) seenFree.add(pick.id);
      return pick;
    }

    function startArtistGame(incoming = null, requestedMode = null, forceNew = false) {
      const list = ensureRoster();
      if (!list.length) {
        toast(I18N ? tr('toastRosterUnavailable') : 'Artist roster unavailable.');
        return false;
      }
      syncArtistFreeRun();
      closeAll();
      stopAudio();
      if (stopDuel) stopDuel();
      stopArtistAudio();
      closeAgDD();

      $('#agQ').value = '';
      $('#agClear').hidden = true;

      if (incoming) {
        const target = byId.get(incoming.id);
        if (!target) return false;
        ag.mode = 'challenge';
        ag.day = '';
        ag.target = target;
        ag.guesses = [];
        ag.done = false;
        ag.won = false;
        ag.hints = [];
        ag.challenge = incoming;
      } else {
        ag.challenge = null;
        if (location.hash.startsWith('#artist=')) {
          history.replaceState(null, '', location.pathname + location.search);
        }
        const mode = requestedMode === 'free' ? 'free' : 'daily';
        if (mode === 'daily' && window.DailyGame && typeof AD.dailyArtist === 'function') {
          const today = window.DailyGame.day();
          const dailyTarget = AD.dailyArtist(list, today) || pickFreeTarget();
          ag.mode = 'daily';
          ag.day = today;
          ag.target = dailyTarget;
          const saved = LS.get(artistDailyKey(today), null);
          if (saved && saved.targetId === dailyTarget.id) {
            ag.guesses = (Array.isArray(saved.guessIds) ? saved.guessIds : []).map((id) => byId.get(id)).filter(Boolean);
            ag.hints = Array.isArray(saved.hints) ? saved.hints : [];
            ag.done = !!saved.done;
            ag.won = !!saved.won;
          } else {
            ag.guesses = [];
            ag.hints = [];
            ag.done = false;
            ag.won = false;
          }
        } else {
          if (forceNew) artistFreeRun = null;
          ag.mode = 'free';
          ag.day = '';
          if (!forceNew && artistFreeRun && artistFreeRun.target) {
            ag.target = artistFreeRun.target;
            ag.guesses = artistFreeRun.guesses.slice();
            ag.hints = artistFreeRun.hints.slice();
            ag.done = false;
            ag.won = false;
          } else {
            ag.target = pickFreeTarget();
            ag.guesses = [];
            ag.done = false;
            ag.won = false;
            ag.hints = [];
            syncArtistFreeRun();
          }
        }
      }
      preloadTargetHit(ag.target);
      if (ag.target && ag.target.art) warmAmbientArt(ag.target.art);

      const wasInArtist = !$('#artistGame').hidden;
      $('#lobby').hidden = true;
      $('#challengeIntro').hidden = true;
      $('#game').hidden = true;
      if ($('#duel')) $('#duel').hidden = true;
      if ($('#dailyHub')) $('#dailyHub').hidden = true;
      if ($('#miniGame')) $('#miniGame').hidden = true;
      if ($('#partyGame')) {
        $('#partyGame').hidden = true;
        if (typeof window !== 'undefined' && window.TuneUpParty && typeof window.TuneUpParty.onHide === 'function') {
          window.TuneUpParty.onHide();
        }
      }
      ag.hubSlot = null;
      ag.hubOnDone = null;
      document.body.dataset.diff = 'artist';
      $('#artistGame').hidden = false;
      dockVolume('#agVolSlot');
      if (ag.challenge) {
        if (typeof document !== 'undefined') document.title = 'Artist Challenge — TuneUp';
      } else {
        syncRoute('artist-detective', {
          query: ag.mode === 'free' ? 'mode=endless' : '',
          title: 'Artist Detective — Guess the Mystery Artist from 6 Clues | TuneUp',
          replace: wasInArtist
        });
      }
      renderAgBoard();
      trackActivity(incoming ? 'artist_challenge_start' : (ag.mode === 'daily' ? 'artist_daily_start' : 'artist_free_start'), { mode: 'artist' });
      if (!ag.done && !isMobileSearchViewport()) setTimeout(() => $('#agQ').focus(), 40);
      return true;
    }

    const ensureArtistReady = () => Promise.all([ensureSongsLoaded(), ensureDuelDataLoaded()]);
    launchArtistChallenge = (incoming) => ensureArtistReady().then(() => startArtistGame(incoming));
    launchArtistMode = (mode) => ensureArtistReady().then(() => startArtistGame(null, mode));
    searchArtistRoster = (q, limit = 10) => {
      const qNorm = norm(q);
      if (!qNorm) return [];
      const list = ensureRoster();
      return list
        .filter((a) => a.hay.includes(qNorm))
        .sort((a, b) => {
          const aPre = a.hay.startsWith(qNorm) ? 0 : ((' ' + a.hay).includes(' ' + qNorm) ? 1 : 2);
          const bPre = b.hay.startsWith(qNorm) ? 0 : ((' ' + b.hay).includes(' ' + qNorm) ? 1 : 2);
          return (aPre - bPre) || (a.rank - b.rank);
        })
        .slice(0, limit);
    };
    launchDailyArtistForHub = (slot, onDone) => ensureSongsLoaded().then(() => ensureDuelDataLoaded()).then(() => {
      const list = ensureRoster();
      if (!list.length) {
        if (onDone) onDone({ score: 0, won: false, shortSummary: 'Unavailable', detail: 'Unavailable' });
        return false;
      }
      const ok = startArtistGame(null, 'free');
      if (!ok) {
        if (onDone) onDone({ score: 0, won: false, shortSummary: 'Unavailable', detail: 'Unavailable' });
        return false;
      }
      const hk = hubArtistKey(slot);
      const parked = artistHubRuns[hk];
      ag.hubSlot = slot;
      ag.hubOnDone = onDone;
      ag.mode = 'free';
      ag.day = '';
      if (parked && parked.target) {
        ag.target = parked.target;
        ag.guesses = parked.guesses.slice();
        ag.hints = parked.hints.slice();
        ag.done = !!parked.done;
        ag.won = !!parked.won;
      } else {
        const dayStr = (slot && slot.day) || (window.DailyGame ? window.DailyGame.day() : '');
        const legacySaved = !(slot && slot.isArchive) && dayStr ? LS.get(artistDailyKey(dayStr), null) : null;
        let target = (dayStr && typeof AD.dailyArtist === 'function') ? AD.dailyArtist(list, dayStr) : null;
        if ((!target || (legacySaved && legacySaved.done)) && window.TuneUpDailyHub) {
          target = window.TuneUpDailyHub.pickDeterministic(list.slice(0, 220), slot.seed + ':artist', 1) || target;
        }
        ag.target = target || list[0];
        ag.guesses = [];
        ag.hints = [];
        ag.done = false;
        ag.won = false;
        syncArtistFreeRun();
      }
      preloadTargetHit(ag.target);
      if (ag.target && ag.target.art) warmAmbientArt(ag.target.art);
      renderAgBoard();
      syncRoute('daily', { title: 'Daily Challenge — TuneUp', replace: true });
      return true;
    });
    syncArtistLang = () => {
      if ($('#artistGame') && !$('#artistGame').hidden) renderAgBoard();
      else syncAgHints();
    };

    if ($('#openDailyArtist')) $('#openDailyArtist').onclick = () => ensureSongsLoaded().then(() => startArtistGame(null, 'daily'));
    $('#openArtistGame').onclick = () => ensureSongsLoaded().then(() => startArtistGame(null, 'free'));
    $('#artistGameBack').onclick = () => {
      if (ag.hubSlot && window.TuneUpDailyUI) {
        syncArtistFreeRun();
        ag.hubSlot = null;
        ag.hubOnDone = null;
        closeAll();
        stopArtistGame();
        window.TuneUpDailyUI.showDailyHub({ keepDay: true });
        return;
      }
      syncArtistFreeRun();
      closeAll();
      UI.lobby();
    };
    const reopenAgDD = () => {
      scrollSearchIntoView($('#agQ'));
      if (ag.done || !$('#agDD').hidden) return;
      const v = $('#agQ').value.trim();
      if (v) openAgDD(v);
    };
    $('#agQ').addEventListener('focus', reopenAgDD);
    $('#agQ').addEventListener('click', reopenAgDD);
    $('#agQ').addEventListener('blur', () => setTimeout(() => {
      if (document.activeElement === $('#agQ')) return;
      if (document.activeElement !== UI.q) setSearchingMode(false);
    }, 140));
    $('#agQ').addEventListener('input', () => {
      $('#agClear').hidden = !$('#agQ').value;
      const v = $('#agQ').value.trim();
      if (!v) { closeAgDD(); setSearchingMode(false); return; }
      openAgDD(v);
    });
    $('#agQ').addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown') { e.preventDefault(); moveAgSel(1); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); moveAgSel(-1); }
      else if (e.key === 'Escape') { closeAgDD(); }
      else if (e.key === 'Enter') {
        e.preventDefault();
        if (!$('#agDD').hidden && ag.sel >= 0 && ag.matches[ag.sel]) {
          submitArtistGuess(ag.matches[ag.sel]);
        } else if (!$('#agDD').hidden && ag.matches.length === 1) {
          submitArtistGuess(ag.matches[0]);
        } else {
          const firstUntried = ag.matches.find((m) => !ag.guesses.some((g) => g.id === m.id));
          if (!$('#agDD').hidden && firstUntried) submitArtistGuess(firstUntried);
          else toast(I18N ? tr('toastPickArtist') : 'Pick an artist from the dropdown list');
        }
      }
    });
    let agTouchStart = null, agLastTouch = 0;
    $('#agDD').addEventListener('mousedown', (e) => e.preventDefault());
    $('#agDD').addEventListener('touchstart', (e) => {
      const t = e.touches && e.touches[0];
      if (t) agTouchStart = { x: t.clientX, y: t.clientY, ms: Date.now() };
    }, { passive: true });
    $('#agDD').addEventListener('touchend', (e) => {
      if (!agTouchStart) return;
      const t = e.changedTouches && e.changedTouches[0];
      const moved = t ? (Math.abs(t.clientX - agTouchStart.x) + Math.abs(t.clientY - agTouchStart.y)) : 999;
      const dur = Date.now() - agTouchStart.ms;
      agTouchStart = null;
      if (moved < 12 && dur < 450) {
        const b = e.target.closest('.dd-item');
        if (b && !b.disabled) {
          agLastTouch = Date.now();
          e.preventDefault();
          const idx = Number(b.dataset.idx);
          if (ag.matches[idx]) submitArtistGuess(ag.matches[idx]);
        }
      }
    });
    $('#agDD').addEventListener('click', (e) => {
      if (Date.now() - agLastTouch < 500) return;
      const b = e.target.closest('.dd-item');
      if (!b || b.disabled) return;
      const idx = Number(b.dataset.idx);
      if (ag.matches[idx]) submitArtistGuess(ag.matches[idx]);
    });
    document.addEventListener('pointerdown', (e) => {
      if ($('#agDD').hidden) return;
      if (!e.target.closest('.ag-search')) closeAgDD();
    });
    $('#agClear').onpointerdown = (e) => e.preventDefault();
    $('#agClear').onclick = () => {
      $('#agQ').value = '';
      $('#agClear').hidden = true;
      closeAgDD();
      setSearchingMode(false);
    };
    if ($('#agHintBtn')) {
      $('#agHintBtn').onclick = () => revealAgHint();
    }
    $('#agGiveUp').onclick = () => giveUpArtist();
    if ($('#agResultArt')) {
      $('#agResultArt').title = 'Tap to pause or resume hit';
      $('#agResultArt').onclick = () => {
        if (ag.done && ag.target && ag.target.topSong) playArtistTrack(ag.target.topSong, 'hit');
      };
    }
    $('#agShareBtn').onclick = () => {
      if (!ag.target) return;
      const challengeUrl = AD.createChallenge(siteUrl(), {
        id: ag.target.id,
        tries: ag.guesses.length,
        won: ag.won
      });
      salin(challengeUrl, 'artist_copy', 'artist');
    };
    if ($('#agCardBtn')) {
      $('#agCardBtn').onclick = () => {
        if (!ag.target) return;
        const rows = ag.guesses.map((g) => AD.compare(g, ag.target).map((t) => t.status));
        const st = artistStats();
        const challengeUrl = AD.createChallenge(siteUrl(), {
          id: ag.target.id,
          tries: ag.guesses.length,
          won: ag.won
        });
        shareScoreCard({
          kind: 'artist',
          mode: ag.mode,
          day: ag.day || '',
          won: ag.won,
          tries: ag.guesses.length,
          maxTries: AD.MAX_TRIES,
          hintsUsed: ag.hints.length,
          best: st.best || 0,
          dailyStreak: st.dailyStreak || 0,
          verdict: ($('#agVerdict') && $('#agVerdict').textContent) || '',
          rows,
          url: siteUrl() + 'artist-detective',
          shareText: 'TuneUp Artist Detective\n' + challengeUrl
        });
      };
    }
    $('#agNextBtn').onclick = () => {
      if (ag.hubSlot && ag.hubOnDone) {
        const hk = hubArtistKey(ag.hubSlot);
        delete artistHubRuns[hk];
        const Hub = window.TuneUpDailyHub;
        const pts = Hub ? Hub.scoreTries(ag.won, ag.guesses.length, AD.MAX_TRIES) : (ag.won ? 100 : 0);
        const sum = ag.won
          ? (settings.lang === 'es' ? ('Acertado en ' + ag.guesses.length + '/10') : ('Solved in ' + ag.guesses.length + '/10'))
          : (settings.lang === 'es' ? 'Fallaste' : 'Missed');
        const name = (ag.target && ag.target.name) || '';
        const cb = ag.hubOnDone;
        ag.hubSlot = null;
        ag.hubOnDone = null;
        stopArtistAudio();
        cb({ score: pts, won: ag.won, shortSummary: sum, detail: name ? (sum + ' · ' + name) : sum });
        return;
      }
      startArtistGame(null, 'free', true);
    };
  })();

  const SPOTIFY_ROUNDS_KEY = 'tl:spotify:rounds';
  const SPOTIFY_PRESET_ROUNDS = new Set(['5', '10', '20', '50', 'all']);
  let spotifyRoundsChoice = (() => {
    const saved = LS.get(SPOTIFY_ROUNDS_KEY, 'all');
    if (saved === 'all') return 'all';
    const n = parseInt(saved, 10);
    return Number.isFinite(n) && n >= 1 ? Math.min(500, n) : 'all';
  })();

  function spotifyRoundsPillLabel() {
    if (spotifyRoundsChoice === 'all') return I18N ? tr('allSongs') : 'All songs';
    return I18N
      ? tr(spotifyRoundsChoice === 1 ? 'nSong' : 'nSongs', { n: spotifyRoundsChoice })
      : (spotifyRoundsChoice + (spotifyRoundsChoice === 1 ? ' song' : ' songs'));
  }

  function syncSpotifyRoundsUI() {
    const key = spotifyRoundsChoice === 'all' ? 'all' : String(spotifyRoundsChoice);
    const isPreset = SPOTIFY_PRESET_ROUNDS.has(key);
    const seg = $('#spotifyRoundsSeg');
    if (seg && typeof seg.querySelectorAll === 'function') {
      for (const b of seg.querySelectorAll('[data-rounds]')) {
        const on = isPreset && b.dataset.rounds === key;
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-checked', String(on));
      }
    }
    const customInput = $('#spotifyRoundsCustom');
    if (customInput) {
      customInput.classList.toggle('active', !isPreset);
      if (isPreset && document.activeElement !== customInput) customInput.value = '';
      else if (!isPreset && customInput.value !== key) customInput.value = key;
    }
    if ($('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden) {
      const modePill = document.querySelector('.classic-section .mode-pill');
      if (modePill) modePill.textContent = spotifyRoundsPillLabel();
    }
  }

  function reloadSpotifyRounds() {
    const saved = LS.get(SPOTIFY_ROUNDS_KEY, 'all');
    if (saved === 'all') spotifyRoundsChoice = 'all';
    else {
      const n = parseInt(saved, 10);
      spotifyRoundsChoice = Number.isFinite(n) && n >= 1 ? Math.min(500, n) : 'all';
    }
    syncSpotifyRoundsUI();
  }

  function setSpotifyRoundsChoice(val) {
    if (val === 'all') {
      spotifyRoundsChoice = 'all';
    } else {
      const n = parseInt(val, 10);
      if (!Number.isFinite(n) || n < 1) return;
      spotifyRoundsChoice = Math.min(500, n);
    }
    LS.set(SPOTIFY_ROUNDS_KEY, spotifyRoundsChoice);
    syncSpotifyRoundsUI();
  }

  function setClassicTab(mode) {
    const tab = mode === 'artist' ? 'artist' : mode === 'spotify' ? 'spotify' : 'filters';
    if ($('#classicFiltersPanel')) $('#classicFiltersPanel').hidden = tab !== 'filters';
    if ($('#classicArtistPanel')) $('#classicArtistPanel').hidden = tab !== 'artist';
    if ($('#classicSpotifyPanel')) $('#classicSpotifyPanel').hidden = tab !== 'spotify';
    if (tab === 'spotify') {
      if (typeof renderPresetPlaylists === 'function') renderPresetPlaylists();
      if (typeof renderRecentPlaylists === 'function') renderRecentPlaylists();
    }
    const modePill = document.querySelector('.classic-section .mode-pill');
    if (modePill) modePill.textContent = tab === 'spotify' ? spotifyRoundsPillLabel() : (I18N ? tr('stages5') : '5 stages');
    if ($('#classicTabs')) {
      for (const b of $('#classicTabs').querySelectorAll('[data-classic-tab]')) {
        const on = b.dataset.classicTab === tab;
        b.setAttribute('aria-pressed', String(on));
        b.setAttribute('aria-selected', String(on));
      }
    }
  }
  if ($('#classicTabs')) {
    $('#classicTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-classic-tab]');
      if (b) setClassicTab(b.dataset.classicTab);
    });
  }
  if ($('#spotifyRoundsSeg')) {
    $('#spotifyRoundsSeg').addEventListener('click', (e) => {
      const b = e.target.closest('[data-rounds]');
      if (!b) return;
      if ($('#spotifyRoundsCustom')) $('#spotifyRoundsCustom').value = '';
      setSpotifyRoundsChoice(b.dataset.rounds);
    });
  }
  if ($('#spotifyRoundsCustom')) {
    $('#spotifyRoundsCustom').addEventListener('input', () => {
      const raw = $('#spotifyRoundsCustom').value.trim();
      if (!raw) { setSpotifyRoundsChoice('all'); return; }
      const n = parseInt(raw, 10);
      if (Number.isFinite(n) && n >= 1) setSpotifyRoundsChoice(n);
    });
    $('#spotifyRoundsCustom').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); startSpotifyPlaylist(); }
    });
  }
  syncSpotifyRoundsUI();

  function matchLocalCatalogTrack(title, artist) {
    const nt = norm(title);
    const primary = norm(String(artist || '').split(/[,&]/)[0]);
    if (!nt || !primary) return null;
    for (let i = 0; i < ALL.length; i++) {
      const c = ALL[i];
      if (norm(c.title) !== nt) continue;
      const ca = norm(c.artist);
      if (ca === primary || ca.includes(primary) || primary.includes(ca)) return c;
    }
    return null;
  }

  const playlistDefaultHint = () => (I18N ? tr('playlistHint') : 'Paste Spotify, Apple Music, or YouTube playlist links (or Ctrl+A Spotify tracks)');

  function parseSpotifyMultiInput(raw) {
    const s = String(raw || '').trim();
    const collections = [];
    const trackIds = [];
    const shortUrls = [];
    const externalUrls = [];
    if (!s) return { collections, trackIds, shortUrls, externalUrls };

    const seenCol = new Set();
    const seenTrk = new Set();
    const seenShort = new Set();
    const seenExt = new Set();

    const addCol = (type, id) => {
      const k = type + ':' + id;
      if (!seenCol.has(k) && collections.length < 10) {
        seenCol.add(k);
        collections.push({ type, id });
      }
    };
    const addTrk = (id) => {
      if (!seenTrk.has(id) && trackIds.length < 500) {
        seenTrk.add(id);
        trackIds.push(id);
      }
    };
    const addExt = (source, url) => {
      const k = source + ':' + url;
      if (!seenExt.has(k) && externalUrls.length < 10) {
        seenExt.add(k);
        externalUrls.push({ source, url });
      }
    };

    // Match all Spotify URLs & URIs (works even when pasted without spaces)
    const urlRe = /(?:https?:\/\/)?(?:open|play)\.spotify\.com\/(?:intl-[a-z-]+\/)?(?:embed\/)?(playlist|album|track)\/([A-Za-z0-9]{22})/gi;
    let m;
    while ((m = urlRe.exec(s)) !== null) {
      const kind = m[1].toLowerCase();
      if (kind === 'track') addTrk(m[2]);
      else addCol(kind, m[2]);
    }
    const uriRe = /spotify:(playlist|album|track):([A-Za-z0-9]{22})/gi;
    while ((m = uriRe.exec(s)) !== null) {
      const kind = m[1].toLowerCase();
      if (kind === 'track') addTrk(m[2]);
      else addCol(kind, m[2]);
    }
    const shortRe = /https?:\/\/(?:spotify\.link|spoti\.fi)\/[A-Za-z0-9_-]+/gi;
    while ((m = shortRe.exec(s)) !== null) {
      if (!seenShort.has(m[0]) && shortUrls.length < 5) {
        seenShort.add(m[0]);
        shortUrls.push(m[0]);
      }
    }

    // Match Apple Music playlists & albums
    const appleRe = /(?:https?:\/\/)?(?:embed\.)?music\.apple\.com\/[^\s"'<>]+/gi;
    while ((m = appleRe.exec(s)) !== null) {
      const full = /^https?:\/\//i.test(m[0]) ? m[0] : ('https://' + m[0]);
      if (/\/(?:playlist\/[^/\s]+\/pl\.[A-Za-z0-9._-]+|playlist\/pl\.[A-Za-z0-9._-]+|album\/(?:[^/\s]+\/)?\d{5,15})/i.test(full)) {
        addExt('apple', full);
      }
    }

    // Match YouTube & YouTube Music playlists
    const ytRe = /(?:https?:\/\/)?(?:(?:www|m|music)\.)?(?:youtube\.com\/(?:playlist|watch)|youtu\.be\/[^\s?#"'<>]+)\?[^\s"'<>]*\blist=([A-Za-z0-9_-]{10,80})/gi;
    while ((m = ytRe.exec(s)) !== null) {
      const listId = m[1];
      if (!/^(WL|LL|LM)$/i.test(listId)) {
        addExt('youtube', 'https://www.youtube.com/playlist?list=' + listId);
      }
    }

    // Backwards-compatible bare 22-char playlist ID or deep-link `album:<id>`
    if (!collections.length && !trackIds.length && !shortUrls.length && !externalUrls.length) {
      if (/^album:[A-Za-z0-9]{22}$/.test(s)) addCol('album', s.slice(6));
      else if (/^[A-Za-z0-9]{22}$/.test(s)) addCol('playlist', s);
    }
    return { collections, trackIds, shortUrls, externalUrls };
  }

  function updateSpotifyInputHint() {
    const inp = $('#spotifyUrl');
    const st = $('#spotifyStatus');
    const field = $('#playlistField');
    if (!inp || !st || spotifyBusy) return;
    const raw = inp.value || '';
    if (!raw.trim()) {
      if (field) field.dataset.src = 'neutral';
      st.textContent = playlistDefaultHint();
      st.classList.remove('err');
      return;
    }
    const parsed = parseSpotifyMultiInput(raw);
    const hasSp = parsed.collections.length + parsed.shortUrls.length + parsed.trackIds.length > 0;
    const firstExt = parsed.externalUrls[0] || null;
    if (field) {
      field.dataset.src = firstExt && !hasSp ? firstExt.source : hasSp ? 'spotify' : 'neutral';
    }
    const cCount = parsed.collections.length + parsed.shortUrls.length + parsed.externalUrls.length;
    const tCount = parsed.trackIds.length;
    st.classList.remove('err');
    if (cCount > 1 && tCount) {
      st.textContent = I18N ? tr('plMultiMix', { c: cCount, t: tCount }) : (cCount + ' playlists + ' + tCount + ' tracks detected — will merge all');
    } else if (cCount > 1) {
      st.textContent = I18N ? tr('plMulti', { c: cCount }) : (cCount + ' playlists detected — will merge all tracks');
    } else if (cCount === 1 && tCount) {
      st.textContent = I18N ? tr('plOnePlusTracks', { t: tCount }) : ('Playlist + ' + tCount + ' track links detected — will auto-merge without duplicates');
    } else if (parsed.externalUrls.length === 1) {
      const src = parsed.externalUrls[0].source === 'apple' ? 'Apple Music' : 'YouTube';
      st.textContent = settings.lang === 'es'
        ? ('Playlist de ' + src + ' detectada — lista para jugar')
        : (src + ' playlist detected — ready to play');
    } else if (hasSp && cCount === 1) {
      st.textContent = settings.lang === 'es'
        ? 'Playlist de Spotify detectada — lista para jugar'
        : 'Spotify playlist detected — ready to play';
    } else if (tCount > 0) {
      st.textContent = I18N
        ? tr('plTracksReady', { t: tCount, unit: tCount === 1 ? 'track' : 'tracks' })
        : (tCount + ' Spotify ' + (tCount === 1 ? 'track' : 'tracks') + ' detected — ready to play');
    } else {
      st.textContent = playlistDefaultHint();
    }
  }

  let spotifyBusy = false;
  async function startSpotifyPlaylist(rawInput, overrideRounds) {
    const raw = String(rawInput || ($('#spotifyUrl') ? $('#spotifyUrl').value : '')).trim();
    const st = $('#spotifyStatus');
    const btn = $('#loadSpotifyBtn');
    const setStatus = (msg, err) => {
      if (!st) return;
      st.textContent = msg;
      st.classList.toggle('err', !!err);
    };
    if (!raw) {
      setStatus(I18N ? tr('playlistNeedLink') : 'Paste a Spotify, Apple Music, or YouTube playlist link first.', true);
      if ($('#spotifyUrl')) $('#spotifyUrl').focus();
      return false;
    }
    if (spotifyBusy) return false;
    spotifyBusy = true;
    if (btn) { btn.disabled = true; btn.textContent = I18N ? tr('loadingBtn') : 'Loading…'; }
    setStatus(I18N ? tr('loadingPlaylist') : 'Loading playlist tracks…', false);

    try {
      const parsed = parseSpotifyMultiInput(raw);
      const spUrls = [
        ...parsed.collections.map((c) => 'https://open.spotify.com/' + c.type + '/' + c.id),
        ...parsed.shortUrls
      ];
      const extUrls = parsed.externalUrls || [];
      const totalCols = spUrls.length + extUrls.length;
      if (!totalCols && !parsed.trackIds.length) {
        setStatus(I18N ? tr('playlistBadLink') : 'Paste a valid Spotify, Apple Music, or YouTube playlist link.', true);
        return false;
      }

      let primaryMeta = null;
      const mergedTracks = [];
      const seenKeys = new Set();
      const loadedTrackIds = new Set();

      const appendTrack = (t, fallbackAlbumName) => {
        if (!t || !t.title || !t.artist) return;
        const key = (t.title + '\0' + t.artist).toLowerCase();
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        if (t.id && /^[A-Za-z0-9]{22}$/.test(t.id)) loadedTrackIds.add(t.id);
        mergedTracks.push(fallbackAlbumName && !t.album ? { ...t, album: fallbackAlbumName } : t);
      };

      // 1. Fetch all Spotify, Apple Music & YouTube playlist/album links in parallel
      if (totalCols) {
        const reqs = [
          ...spUrls.map((u) => '/api/spotify?url=' + encodeURIComponent(u)),
          ...extUrls.map((e) => '/api/playlist?url=' + encodeURIComponent(e.url))
        ];
        const colResults = await Promise.all(reqs.map(async (endpoint) => {
          const r = await fetch(endpoint, { signal: AbortSignal.timeout(15000) });
          const d = await r.json().catch(() => null);
          return { ok: r.ok && d && d.ok, data: d };
        }));
        let lastErr = '';
        for (const item of colResults) {
          if (!item.ok) { lastErr = (item.data && item.data.error) || lastErr; continue; }
          const d = item.data;
          if (!primaryMeta) primaryMeta = d;
          for (const t of (d.tracks || [])) {
            appendTrack(t, d.type === 'album' ? d.name : '');
          }
        }
        if (!mergedTracks.length && !parsed.trackIds.length) {
          setStatus(lastErr || (I18N ? tr('playlistNoTracks') : 'Could not load that playlist. Make sure it is Public.'), true);
          return false;
        }
      }

      // 2. Fetch ONLY missing Spotify track IDs (skips tracks already loaded from the playlist!)
      const missingTrackIds = parsed.trackIds.filter((id) => !loadedTrackIds.has(id));
      if (missingTrackIds.length) {
        const batchSize = 20;
        const batches = [];
        for (let i = 0; i < missingTrackIds.length; i += batchSize) {
          batches.push(missingTrackIds.slice(i, i + batchSize));
        }
        let doneTracks = 0;
        const totalNeed = missingTrackIds.length;
        const baseCount = mergedTracks.length;
        const batchOut = new Array(batches.length);
        let cursor = 0;

        const runWorker = async () => {
          while (cursor < batches.length) {
            const idx = cursor++;
            const chunk = batches[idx];
            try {
              const r = await fetch('/api/spotify?tracks=' + encodeURIComponent(chunk.join(',')), {
                signal: AbortSignal.timeout(15000)
              });
              const d = await r.json().catch(() => null);
              batchOut[idx] = (r.ok && d && d.ok && Array.isArray(d.tracks)) ? d.tracks : [];
            } catch {
              batchOut[idx] = [];
            }
            doneTracks += chunk.length;
            setStatus('Loading Spotify tracks… ' + Math.min(baseCount + doneTracks, baseCount + totalNeed) + '/' + (baseCount + totalNeed), false);
          }
        };
        await Promise.all(Array.from({ length: Math.min(3, batches.length) }, runWorker));
        for (const list of batchOut) {
          for (const t of (list || [])) appendTrack(t, '');
        }
      }

      if (!mergedTracks.length) {
        setStatus(I18N ? tr('playlistNoTracks') : 'No playable tracks found. Check your links and try again.', true);
        return false;
      }

      const source = (primaryMeta && primaryMeta.source) || 'spotify';
      const isSingleAlbum = !!(primaryMeta && primaryMeta.type === 'album' && totalCols === 1 && !missingTrackIds.length);
      const customId = primaryMeta ? primaryMeta.id : ('tracks:' + mergedTracks.length + ':' + Date.now().toString(36));
      const label = primaryMeta
        ? (totalCols > 1 ? primaryMeta.name + ' +' + (totalCols - 1) : primaryMeta.name)
        : 'Playlist Mix';
      const cover = (primaryMeta && primaryMeta.cover) || '';

      const songs = mergedTracks.map((t, i) => {
        const local = matchLocalCatalogTrack(t.title, t.artist);
        const localThumb = local && local.art ? local.art : '';
        const localHd = localThumb ? localThumb.replace(/\b(?:100|200|300)x(?:100|200|300)\b/, '600x600') : '';
        const directThumb = t.artThumb || t.art || '';
        const directHd = t.art || t.artThumb || '';
        // Album: semua lagu memang memakai cover album itu. Playlist/tracks: JANGAN
        // pakai foto playlist untuk lagu -- pakai cover asli track / katalog / oEmbed.
        const listArt = directThumb || localThumb || (isSingleAlbum ? cover : '');
        const revealArt = directHd || localHd || (isSingleAlbum ? cover : '');
        const resolvedTid = Number(t.trackId) || (local && local.trackId) || 0;
        const trackLink = t.spotifyUrl || t.externalUrl || (primaryMeta && source === 'spotify' ? ('https://open.spotify.com/' + primaryMeta.type + '/' + primaryMeta.id) : '');
        const pre = t.preview ? {
          trackId: resolvedTid,
          preview: t.preview,
          art: revealArt || cover || '',
          title: t.title,
          artist: t.artist,
          album: t.album || (isSingleAlbum ? label : ''),
          year: t.year ? String(t.year) : (local && local.year ? String(local.year) : ''),
          link: trackLink,
          fromSpotify: true
        } : null;
        return {
          slug: 'sp:' + customId + ':' + (t.id || i),
          title: t.title,
          artist: t.artist,
          tier: 1,
          genre: source,
          year: t.year || (local && local.year) || 0,
          art: listArt,
          hdArt: revealArt,
          spotifyUrl: t.spotifyUrl || t.externalUrl || '',
          artTried: !!(listArt || isSingleAlbum || !t.spotifyUrl),
          trackId: resolvedTid,
          pre,
          hay: norm(t.title + ' ' + t.artist)
        };
      });

      const chosenRounds = overrideRounds != null ? overrideRounds : spotifyRoundsChoice;
      const rounds = chosenRounds === 'all'
        ? songs.length
        : Math.max(1, Math.min(songs.length, parseInt(chosenRounds, 10) || songs.length));

      S.daily = null; S.challenge = null; S.runChallenge = null;
      S.custom = {
        id: 'sp:' + customId,
        kind: 'spotify',
        source,
        sourceUrl: (totalCols === 1 && extUrls.length === 1 && !missingTrackIds.length) ? extUrls[0].url : '',
        spotifyId: (primaryMeta && source === 'spotify' && totalCols === 1 && !missingTrackIds.length) ? primaryMeta.id : '',
        spotifyType: isSingleAlbum ? 'album' : 'playlist',
        label,
        owner: (primaryMeta && primaryMeta.owner) || (source === 'apple' ? 'Apple Music' : source === 'youtube' ? 'YouTube' : 'Spotify'),
        cover,
        rounds,
        fullRounds: rounds,
        songs
      };
      const recentUrl = (totalCols === 1 && extUrls.length === 1 && !missingTrackIds.length)
        ? extUrls[0].url
        : (primaryMeta && source === 'spotify' && totalCols === 1 && !missingTrackIds.length)
        ? ('https://open.spotify.com/' + primaryMeta.type + '/' + primaryMeta.id)
        : (raw.length <= 2000 ? raw : '');
      if (recentUrl) {
        pushRecentPlaylist({
          id: customId,
          url: recentUrl,
          label,
          source,
          count: songs.length,
          cover: /^https:\/\//.test(cover) ? cover : ''
        });
      }
      switchRun();
      S.stages = []; S.stage = 0; S.runDone = false;
      saveRun();
      setStatus(playlistDefaultHint(), false);
      if ($('#spotifyUrl') && typeof $('#spotifyUrl').blur === 'function') $('#spotifyUrl').blur();
      if ($('#spotifyRoundsCustom') && typeof $('#spotifyRoundsCustom').blur === 'function') $('#spotifyRoundsCustom').blur();
      UI.clearInput();
      UI.game();
      load();
      prefetchSpotifyArt(songs);   // cover asli lagu Spotify menyusul di latar
      return true;
    } catch (e) {
      setStatus(I18N ? tr('playlistUnreachable') : 'Could not reach playlist provider right now. Check your connection and try again.', true);
      return false;
    } finally {
      spotifyBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = I18N ? tr('playlistPlay') : 'Play'; }
    }
  }

  const PRESET_LABELS = {
    indo: 'presetIndo', kpop: 'presetKpop', anime: 'presetAnime', throwback: 'presetThrowback',
    y10s: 'presetY10s', y90s: 'presetY90s', y20s: 'presetY20s',
    rock: 'presetRock', hiphop: 'presetHiphop', rnb: 'presetRnb', indie: 'presetIndie', edm: 'presetEdm'
  };
  const PRESET_PAGE_SIZE = 4;
  let presetPage = 0;
  function presetLabel(p) {
    if (!p) return '';
    const key = PRESET_LABELS[p.id];
    return (I18N && key) ? tr(key) : p.name;
  }
  function presetPoolCount(p) {
    if (!p) return 0;
    if (Array.isArray(p.tracks)) return p.tracks.length;
    if (p.filter && p.filter.limit) return p.filter.limit;
    return 50;
  }
  function shuffleList(arr) {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }
  function resolvePresetSongs(preset) {
    if (Array.isArray(preset.tracks) && preset.tracks.length) {
      const list = preset.tracks.map((t, i) => {
        const title = t[0], artist = t[1], year = t[2] || 0, trackId = Number(t[3]) || 0, art = t[4] || '';
        const hdArt = art ? art.replace(/\b(?:100|200|300)x(?:100|200|300)\b/, '600x600') : '';
        return {
          slug: 'preset:' + preset.id + ':' + (trackId || i),
          title, artist, tier: 1, genre: 'preset', year, art, hdArt, artTried: true, trackId, pre: null,
          hay: norm(title + ' ' + artist)
        };
      });
      return shuffleList(list);
    }
    if (preset.filter) {
      const f = preset.filter;
      const tierMax = Number(f.tierMax) || 2;
      const limit = Math.max(5, Number(f.limit) || 50);
      const eraRule = f.era && ERAS[f.era];
      const pool = ALL.filter((s) => {
        if (!s || !s.trackId) return false;
        if (s.tier > tierMax) return false;
        if (f.genre && s.genre !== f.genre) return false;
        if (eraRule && !eraRule.hit(s.year)) return false;
        return true;
      });
      const picked = shuffleList(pool).slice(0, limit);
      return picked.map((s) => ({
        slug: 'preset:' + preset.id + ':' + s.trackId,
        title: s.title, artist: s.artist, tier: s.tier || 1, genre: s.genre || 'preset',
        year: s.year || 0, art: s.art || '', hdArt: s.art ? s.art.replace(/\b(?:100|200|300)x(?:100|200|300)\b/, '600x600') : '',
        artTried: true, trackId: s.trackId, pre: null, hay: s.hay || norm(s.title + ' ' + s.artist)
      }));
    }
    return [];
  }
  function renderPresetPlaylists() {
    const host = $('#presetPlaylists');
    const list = (typeof window !== 'undefined' && Array.isArray(window.TUNEUP_PRESETS)) ? window.TUNEUP_PRESETS : [];
    if (!host) return;
    if (!list.length) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    const pages = Math.max(1, Math.ceil(list.length / PRESET_PAGE_SIZE));
    presetPage = ((presetPage % pages) + pages) % pages;
    const slice = list.slice(presetPage * PRESET_PAGE_SIZE, (presetPage + 1) * PRESET_PAGE_SIZE);
    const lbl = I18N ? tr('quickPresets') : 'Quick playlists';
    const refLbl = I18N ? tr('refreshPresets') : 'Refresh';
    host.innerHTML =
      '<div class="recent-pl-head">' +
        '<span class="recent-pl-lbl">' + esc(lbl) + '</span>' +
        (pages > 1
          ? '<button type="button" class="recent-pl-clear preset-pl-refresh" id="refreshPresets" aria-label="' + esc(refLbl) + '">' +
              '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 1 2.4 5.7M4 12V7m0 5h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
              '<span>' + esc(refLbl) + '</span>' +
            '</button>'
          : '') +
      '</div>' +
      '<div class="preset-pl-list">' +
        slice.map((p) => {
          const title = presetLabel(p);
          const count = presetPoolCount(p);
          const cover = p.cover || (p.tracks && p.tracks[0] && p.tracks[0][4]) || '';
          return '<button type="button" class="preset-pl-chip" data-preset-pl="' + esc(p.id) + '" title="' + esc(title) + '">' +
            (cover ? '<img class="preset-pl-art" src="' + esc(cover) + '" alt="" loading="lazy" decoding="async">' : '<span class="recent-pl-dot" aria-hidden="true"></span>') +
            '<span class="preset-pl-name">' + esc(title) + '</span>' +
            '<span class="preset-pl-cnt">' + esc(String(count)) + '</span>' +
          '</button>';
        }).join('') +
      '</div>';
    host.hidden = false;
  }
  function startPresetPlaylist(presetId, overrideRounds) {
    const list = (typeof window !== 'undefined' && Array.isArray(window.TUNEUP_PRESETS)) ? window.TUNEUP_PRESETS : [];
    const preset = list.find((p) => p && p.id === String(presetId || '').toLowerCase());
    if (!preset) return false;
    if (preset.filter && !catalogHydrated) {
      ensureSongsLoaded().then(() => startPresetPlaylist(presetId, overrideRounds));
      return true;
    }
    const songs = resolvePresetSongs(preset);
    if (!songs.length) return false;
    const label = presetLabel(preset);
    const cover = preset.cover || (songs[0] && songs[0].art) || '';
    const chosenRounds = overrideRounds != null ? overrideRounds : spotifyRoundsChoice;
    const rounds = chosenRounds === 'all'
      ? songs.length
      : Math.max(1, Math.min(songs.length, parseInt(chosenRounds, 10) || songs.length));
    S.daily = null; S.challenge = null; S.runChallenge = null;
    S.custom = {
      id: 'preset:' + preset.id,
      presetId: preset.id,
      kind: 'spotify',
      source: 'preset',
      sourceUrl: '',
      spotifyId: '',
      spotifyType: 'playlist',
      label,
      owner: 'TuneUp',
      cover,
      rounds,
      fullRounds: rounds,
      songs
    };
    switchRun();
    S.stages = []; S.stage = 0; S.runDone = false;
    saveRun();
    if ($('#spotifyUrl') && typeof $('#spotifyUrl').blur === 'function') $('#spotifyUrl').blur();
    if ($('#spotifyRoundsCustom') && typeof $('#spotifyRoundsCustom').blur === 'function') $('#spotifyRoundsCustom').blur();
    UI.clearInput();
    UI.game();
    load();
    return true;
  }
  if ($('#presetPlaylists')) {
    $('#presetPlaylists').addEventListener('click', (e) => {
      if (e.target.closest('#refreshPresets')) {
        presetPage += 1;
        renderPresetPlaylists();
        return;
      }
      const chip = e.target.closest('[data-preset-pl]');
      if (!chip || spotifyBusy) return;
      startPresetPlaylist(chip.dataset.presetPl);
    });
  }

  const RECENT_PL_KEY = 'tl:recentPlaylists';
  const RECENT_PL_MAX = 5;
  function loadRecentPlaylists() {
    const raw = LS.get(RECENT_PL_KEY, []);
    if (!Array.isArray(raw)) return [];
    return raw.filter((x) => x && typeof x.url === 'string' && x.url.trim() && typeof x.label === 'string' && x.label.trim()).slice(0, RECENT_PL_MAX);
  }
  function pushRecentPlaylist(entry) {
    if (!entry || !entry.url || !entry.label) return;
    const key = String(entry.id || entry.url).toLowerCase();
    const list = loadRecentPlaylists().filter((x) => String(x.id || x.url).toLowerCase() !== key && x.url !== entry.url);
    list.unshift({
      id: String(entry.id || '').slice(0, 80),
      url: String(entry.url).trim(),
      label: String(entry.label).trim().slice(0, 80),
      source: (entry.source === 'apple' || entry.source === 'youtube') ? entry.source : 'spotify',
      count: Math.max(1, Number(entry.count) || 1),
      cover: typeof entry.cover === 'string' && /^https:\/\//.test(entry.cover) ? entry.cover : '',
      at: Date.now()
    });
    LS.set(RECENT_PL_KEY, list.slice(0, RECENT_PL_MAX));
    renderRecentPlaylists();
  }
  function clearRecentPlaylists() {
    LS.del(RECENT_PL_KEY);
    renderRecentPlaylists();
  }
  function renderRecentPlaylists() {
    const host = $('#recentPlaylists');
    if (!host) return;
    const list = loadRecentPlaylists();
    if (!list.length) {
      host.hidden = true;
      host.innerHTML = '';
      return;
    }
    const lbl = I18N ? tr('recentPlaylists') : 'Recent playlists';
    const clr = I18N ? tr('clearBtn') : 'Clear';
    host.innerHTML =
      '<div class="recent-pl-head">' +
        '<span class="recent-pl-lbl">' + esc(lbl) + '</span>' +
        '<button type="button" class="recent-pl-clear" id="clearRecentPlaylists">' + esc(clr) + '</button>' +
      '</div>' +
      '<div class="recent-pl-list">' +
        list.map((item, idx) =>
          '<button type="button" class="recent-pl-chip" data-recent-pl="' + idx + '" data-src="' + esc(item.source) + '" title="' + esc(item.label) + '">' +
            (item.cover
              ? '<img class="recent-pl-art" src="' + esc(item.cover) + '" alt="" loading="lazy" decoding="async">'
              : '<span class="recent-pl-dot" aria-hidden="true"></span>') +
            '<span class="recent-pl-name">' + esc(item.label) + '</span>' +
            '<span class="recent-pl-cnt">' + esc(String(item.count)) + '</span>' +
          '</button>'
        ).join('') +
      '</div>';
    host.hidden = false;
  }

  if ($('#recentPlaylists')) {
    $('#recentPlaylists').addEventListener('click', (e) => {
      if (e.target.closest('#clearRecentPlaylists')) {
        clearRecentPlaylists();
        toast(I18N ? tr('toastRecentPlaylistsCleared') : 'Recent playlists cleared');
        return;
      }
      const chip = e.target.closest('[data-recent-pl]');
      if (!chip || spotifyBusy) return;
      const idx = Number(chip.dataset.recentPl);
      const item = loadRecentPlaylists()[idx];
      if (!item || !item.url) return;
      if ($('#spotifyUrl')) $('#spotifyUrl').value = item.url;
      if ($('#spotifyClear')) $('#spotifyClear').hidden = false;
      updateSpotifyInputHint();
      startSpotifyPlaylist(item.url);
    });
  }

  if ($('#spotifyUrl')) {
    $('#spotifyUrl').addEventListener('paste', (e) => {
      const txt = e.clipboardData && e.clipboardData.getData('text');
      if (!txt || !/[\r\n]/.test(txt)) return;
      e.preventDefault();
      const inp = $('#spotifyUrl');
      const normalized = txt.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
      const start = inp.selectionStart ?? inp.value.length;
      const end = inp.selectionEnd ?? inp.value.length;
      const before = inp.value.slice(0, start);
      const after = inp.value.slice(end);
      const joinBefore = before && !/\s$/.test(before) ? ' ' : '';
      const joinAfter = after && !/^\s/.test(after) ? ' ' : '';
      inp.value = (before + joinBefore + normalized + joinAfter + after).trim();
      if ($('#spotifyClear')) $('#spotifyClear').hidden = !inp.value;
      updateSpotifyInputHint();
    });
    $('#spotifyUrl').addEventListener('input', () => {
      if ($('#spotifyClear')) $('#spotifyClear').hidden = !$('#spotifyUrl').value;
      updateSpotifyInputHint();
    });
    $('#spotifyUrl').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); startSpotifyPlaylist(); }
    });
  }
  if ($('#spotifyClear')) {
    $('#spotifyClear').onclick = () => {
      $('#spotifyUrl').value = '';
      $('#spotifyClear').hidden = true;
      updateSpotifyInputHint();
      $('#spotifyUrl').focus();
    };
  }
  if ($('#loadSpotifyBtn')) {
    $('#loadSpotifyBtn').onclick = () => startSpotifyPlaylist();
  }
  if ($('#steps')) {
    $('#steps').addEventListener('wheel', (e) => {
      const h = $('#steps');
      if (!h.classList.contains('many') || Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return;
      if (h.scrollWidth > h.clientWidth) {
        e.preventDefault();
        h.scrollLeft += e.deltaY;
      }
    }, { passive: false });
  }

  UI.buildControls();
  if ($('#classicSpotifyPanel') && !$('#classicSpotifyPanel').hidden) {
    renderPresetPlaylists();
    renderRecentPlaylists();
  }
  UI.render();
  UI.lobby({ skipRoute: true }); // selalu mulai dari layar pilih mode tanpa menghapus URL deep-link
  if (currentRouteSlug() === 'es' && I18N) {
    settings.lang = I18N.set('es', localStorage);
    renderSettings();
  }
  if (settings.lang === 'es') applyLanguage();

  function applyDeepLink() {
    const hash = location.hash || '';
    const rawPath = String((locObj() && locObj().pathname) || '/');
    const slug = currentRouteSlug();
    if (/^\/es(\/|$)/i.test(rawPath) && I18N && settings.lang !== 'es') {
      settings.lang = I18N.set('es', localStorage);
      renderSettings();
      applyLanguage();
    }
    if (hash.startsWith('#mg=') && window.TuneUpDailyUI && typeof window.TuneUpDailyUI.openMiniChallenge === 'function') {
      if (window.TuneUpDailyUI.openMiniChallenge(hash)) return true;
    }
    if (slug === 'es') {
      if ($('#lobby') && $('#lobby').hidden) UI.lobby({ skipRoute: true });
      if (typeof document !== 'undefined') document.title = DEFAULT_TITLE_ES;
      return true;
    }
    if (hash === '#daily' || slug === 'daily') {
      if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.showDailyHub === 'function') window.TuneUpDailyUI.showDailyHub({ skipRoute: true });
      else startDaily();
      return true;
    }
    const MINI_ROUTE_MAP = {
      'cover-pixel': 'cover',
      'mv-frame': 'mv',
      'mv-spot': 'mv',
      'album-color': 'mv',
      'hair-peek': 'hair',
      'hairspot': 'hair',
      'fact-or-cap': 'fact',
      'lyric-guess': 'lyric',
      'finish-the-lyric': 'finish'
    };
    if (MINI_ROUTE_MAP[slug] && window.TuneUpDailyUI && typeof window.TuneUpDailyUI.startFreeMiniGame === 'function') {
      window.TuneUpDailyUI.startFreeMiniGame(MINI_ROUTE_MAP[slug], { skipRoute: true });
      return true;
    }

    const quizSlug = currentQuizSlug();
    if (quizSlug) {
      const qa = resolveQuizArtist(quizSlug);
      if (qa && qa.name) {
        startCustom(qa.id || ('local:' + qa.name), qa.name, true, qa.slug);
        return true;
      }
    }

    let params;
    try { params = new URLSearchParams(location.search || ''); } catch (e) { params = { get: () => null }; }

    if (slug === 'party' || hash === '#party' || params.get('room')) {
      const rm = String(params.get('room') || '').trim().toUpperCase();
      openPartyRoom(rm, { skipRoute: slug === 'party' && !rm });
      return true;
    }

    if (hash === '#duel' || slug === 'duel') {
      if (launchDuelMode) {
        const deck = (params.get('deck') || '').toLowerCase();
        launchDuelMode(deck === 'year' || deck === 'streams' ? deck : undefined);
        return true;
      }
    }
    if (hash === '#artist' || slug === 'artist-detective' || slug === 'detective') {
      if (launchArtistMode) {
        const sub = (params.get('mode') || '').toLowerCase();
        launchArtistMode((sub === 'endless' || sub === 'free') ? 'free' : 'daily');
        return true;
      }
    }

    const presetParam = (params.get('preset') || '').trim().toLowerCase();
    if (presetParam) {
      const spSongs = parseInt(params.get('songs') || '', 10);
      if (Number.isFinite(spSongs) && spSongs >= 1) setSpotifyRoundsChoice(spSongs);
      setClassicTab('spotify');
      if (startPresetPlaylist(presetParam, Number.isFinite(spSongs) && spSongs >= 1 ? spSongs : undefined)) return true;
    }

    const sp = (params.get('playlist') || params.get('spotify') || (slug === 'spotify' ? (params.get('id') || '') : '')).trim();
    if (sp) {
      const spSongs = parseInt(params.get('songs') || '', 10);
      if (Number.isFinite(spSongs) && spSongs >= 1) setSpotifyRoundsChoice(spSongs);
      setClassicTab('spotify');
      if ($('#spotifyUrl') && /^https?:\/\//i.test(sp)) {
        $('#spotifyUrl').value = sp;
        if ($('#spotifyClear')) $('#spotifyClear').hidden = false;
        updateSpotifyInputHint();
      }
      startSpotifyPlaylist(sp, Number.isFinite(spSongs) && spSongs >= 1 ? spSongs : undefined);
      return true;
    }
    if (slug === 'spotify') {
      setClassicTab('spotify');
      if ($('#spotifyUrl') && typeof $('#spotifyUrl').focus === 'function') $('#spotifyUrl').focus();
      return false;
    }
    if (slug === 'artist') {
      const aid = (params.get('id') || '').trim();
      const aname = (params.get('name') || '').trim();
      if (aid && aname) { startCustom(aid, aname, true); return true; }
      setClassicTab('artist');
      openCustom();
      return false;
    }

    const genreAliases = { 'hip-hop': 'hiphop', electronic: 'edm', other: 'lain' };
    const eraAliases = { '2000s': 'y00', '2010s': 'y10', '2020s': 'y20', classic: 'old', before2000: 'old' };
    const parseParamMulti = (raw, aliases, validKeys) => {
      if (!raw) return '';
      const mapped = String(raw).toLowerCase().split(',').map((t) => {
        const k = t.trim();
        return aliases[k] || k;
      }).filter((k) => k === 'all' || validKeys.includes(k));
      return mapped.length ? normalizeMulti(mapped, validKeys) : '';
    };
    const g = parseParamMulti(params.get('genre'), genreAliases, GENRE_KEYS);
    const e = parseParamMulti(params.get('era'), eraAliases, ERA_KEYS);
    let changed = false;
    if (g) { S.genre = g; LS.set('tl:genre', g); changed = true; }
    if (e) { S.era = e; LS.set('tl:era', e); changed = true; }
    if (changed) {
      switchRun();
      UI.buildControls();
      UI.refreshLobby();
    }

    const mode = (params.get('mode') || '').toLowerCase();
    if (mode === 'daily') {
      if (window.TuneUpDailyUI && typeof window.TuneUpDailyUI.showDailyHub === 'function') window.TuneUpDailyUI.showDailyHub();
      else startDaily();
      return true;
    }
    if (mode === 'duel' && launchDuelMode) {
      const deck = (params.get('deck') || '').toLowerCase();
      launchDuelMode(deck === 'year' || deck === 'streams' ? deck : undefined);
      return true;
    }
    if (mode === 'artist' && launchArtistMode) { launchArtistMode(); return true; }
    if ((mode === 'classic' || slug === 'classic') && $('#start') && !$('#start').disabled) {
      ensureSongsLoaded().then(() => {
        buildPool();
        loadRun();
        if (S.runDone) { UI.runResult(); return; }
        UI.game();
        load();
      });
      return true;
    }
    return changed;
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('popstate', () => {
      routingFromPop = true;
      try {
        closeAll();
        if (showIncomingChallenge()) return;
        const slug = currentRouteSlug();
        if (!slug && !location.hash && !(location.search && /mode=|spotify=/i.test(location.search))) {
          UI.lobby({ replaceRoute: true });
          return;
        }
        if (!applyDeepLink()) UI.lobby({ replaceRoute: true });
      } finally {
        routingFromPop = false;
      }
    });
  }

  let miniAudio = null, miniAudioEpoch = 0, miniArtEl = null;
  let miniYtPlayer = null, miniYtId = '', miniYtReady = false, miniYtPlaying = false, miniYtWatchdog = 0, ytApiPromise = null;
  function ensureYouTubeApi() {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !document.head) return Promise.resolve(null);
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
    if (ytApiPromise) return ytApiPromise;
    ytApiPromise = new Promise((resolve) => {
      let settled = false;
      const done = (val) => { if (!settled) { settled = true; clearTimeout(tid); resolve(val); } };
      const tid = setTimeout(() => { ytApiPromise = null; done(null); }, 5500);
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        try { if (typeof prev === 'function') prev(); } catch (e) {}
        done(window.YT && typeof window.YT.Player === 'function' ? window.YT : null);
      };
      const sc = document.createElement('script');
      sc.src = 'https://www.youtube.com/iframe_api';
      sc.async = true;
      sc.onerror = () => { ytApiPromise = null; done(null); };
      document.head.appendChild(sc);
    });
    return ytApiPromise;
  }
  function destroyMiniYt() {
    clearTimeout(miniYtWatchdog);
    miniYtWatchdog = 0;
    miniYtReady = false;
    miniYtPlaying = false;
    miniYtId = '';
    if (miniYtPlayer) {
      try { miniYtPlayer.destroy(); } catch (e) {}
      miniYtPlayer = null;
    }
  }
  function syncMiniVolume() {
    if (miniAudio) miniAudio.volume = S.muted ? 0 : S.vol;
    if (miniYtPlayer && miniYtReady) {
      try {
        if (S.muted) miniYtPlayer.mute();
        else {
          miniYtPlayer.unMute();
          miniYtPlayer.setVolume(Math.round(Math.max(0, Math.min(1, S.vol)) * 100));
        }
      } catch (e) {}
    }
  }
  function cancelMiniSeg(nextState) {
    if (miniSegRaf) { cancelAnimationFrame(miniSegRaf); miniSegRaf = 0; }
    miniSegStopSec = null;
    if (nextState && typeof miniSegOnState === 'function') {
      try { miniSegOnState(nextState); } catch (e) {}
    }
  }
  function stopMiniPreview() {
    miniAudioEpoch++;
    cancelMiniSeg('paused');
    miniSegOnState = null;
    if (miniAudio) {
      try { miniAudio.pause(); miniAudio.currentTime = 0; } catch (e) {}
      miniAudio.datasetTrack = '';
    }
    destroyMiniYt();
    if (miniArtEl) { miniArtEl.dataset.playing = '0'; miniArtEl = null; }
  }
  function undockMiniVolume() {
    const vol = volDockEl || $('#volDock');
    const mg = $('#miniGame');
    if (vol && (!vol.parentNode || (mg && typeof mg.contains === 'function' && mg.contains(vol)))) {
      dockVolume('#gameVolSlot');
    }
  }
  pauseMiniAudio = () => {
    cancelMiniSeg('paused');
    if (miniAudio && !miniAudio.paused) {
      try { miniAudio.pause(); } catch (e) {}
      if (miniArtEl) miniArtEl.dataset.playing = '0';
    }
    if (miniYtPlayer && miniYtReady && miniYtPlaying) {
      try { miniYtPlayer.pauseVideo(); } catch (e) {}
      miniYtPlaying = false;
      if (miniArtEl) miniArtEl.dataset.playing = '0';
    }
    clearMediaSessionState('paused');
  };
  async function startDailySongForHub(slot, onDone) {
    closeAll();
    if (!catalogHydrated) await ensureSongsLoaded();
    const hk = slot ? (slot.seed + (slot.isArchive ? ':arch' : '')) : '';
    const parked = hk ? songHubRuns[hk] : null;
    const day = (slot && slot.day) || window.DailyGame.day();
    let songs = (parked && Array.isArray(parked.songs) && parked.songs.length)
      ? parked.songs
      : window.DailyGame.plan(window.DAILY_POOL_V1, day).map((s) => ({
          title: s[0], artist: s[1], tier: s[2], region: s[3], genre: s[4], year: s[5], art: s[6],
          trackId: s[7] || null,
          slug: slug(s), hay: norm(s[0] + ' ' + s[1])
        }));
    if (!parked) {
      const saved = !(slot && slot.isArchive) && window.DailyGame.restore(LS.get(dailyKey(day)) || LS.get('tl:daily:v1:' + day), songs.map((s) => s.slug));
      // If legacy daily song already played today, seed a fresh iconic T1-2 hit so Daily Hub slot is always playable!
      if (saved && saved.runDone && window.TuneUpDailyHub) {
        const topPool = ALL.filter((s) => s.tier <= (slot.diffTier === 1 ? 1 : 2) && !CLASSIC_ALL_SKIP_ARTISTS.has(s.artist));
        const fresh = window.TuneUpDailyHub.pickDeterministic(topPool.length ? topPool : ALL, slot.seed + ':song', 1);
        if (fresh) songs = [fresh];
      }
    }
    dailyHubSongCb = { slot, onDone };
    S.daily = { day, songs, isArchive: !!(slot && slot.isArchive) };
    S.custom = null; S.challenge = null; S.runChallenge = null;
    switchRun();
    if (parked) {
      Object.assign(S, { stage: 0, stages: parked.stages.slice(), runDone: false });
      S.guesses = parked.guesses.slice();
      S.done = !!parked.done;
      S.won = !!parked.won;
    } else {
      Object.assign(S, { stage: 0, stages: [], runDone: false });
      S.guesses = []; S.done = false; S.won = false;
    }
    S.song = null; S.meta = null;
    if (!parked) loadRun();
    UI.clearInput(); UI.game();
    await load();
  }

  if (typeof window !== 'undefined' && window.TuneUpDailyUI && typeof window.TuneUpDailyUI.init === 'function') {
    window.TuneUpDailyUI.init({
      showLobby: () => { stopMiniPreview(); undockMiniVolume(); UI.lobby(); },
      hidePrimaryScreens: () => {
        stopMiniPreview();
        undockMiniVolume();
        if (stopDuel) stopDuel();
        if (stopArtistGame) stopArtistGame();
        $('#lobby').hidden = true;
        $('#challengeIntro').hidden = true;
        $('#game').hidden = true;
        if ($('#duel')) $('#duel').hidden = true;
        if ($('#artistGame')) $('#artistGame').hidden = true;
      },
      startDailySongForHub,
      startDailyArtistForHub: (slot, onDone) => ensureSongsLoaded().then(() => launchDailyArtistForHub && launchDailyArtistForHub(slot, onDone)),
      startDailyDuelForHub: (slot, onDone) => launchDailyDuelForHub && launchDailyDuelForHub(slot, onDone),
      searchSongs: (q, limit = 10) => searchIndex(q).slice(0, limit),
      searchArtists: (q, limit = 10) => (searchArtistRoster ? searchArtistRoster(q, limit) : []),
      getAllSongs: () => ALL,
      ensureSongsReady: ensureSongsLoaded,
      ensureHubDataReady: ensureDailyHubDataLoaded,
      isCatalogReady: () => catalogHydrated,
      stopAudio: () => { stopAudio(); stopMiniPreview(); },
      dockMiniVolume: () => dockVolume('#mgVolSlot'),
      undockMiniVolume,
      playLyricAudio: async (opts) => {
        const { ytId, startSec = 0, hostEl, artEl, auto, toggle, restart, onFallback } = opts || {};
        if (!ytId || !hostEl || (typeof location !== 'undefined' && location.protocol === 'file:')) {
          if (typeof onFallback === 'function') onFallback();
          return;
        }
        if (miniYtPlayer && miniYtId === ytId && miniYtReady) {
          if (restart) {
            stopAudio();
            syncMiniVolume();
            try { miniYtPlayer.seekTo(startSec, true); miniYtPlayer.playVideo(); } catch (e) {}
            return;
          }
          if (toggle) {
            try {
              if (miniYtPlaying) miniYtPlayer.pauseVideo();
              else { stopAudio(); syncMiniVolume(); miniYtPlayer.playVideo(); }
            } catch (e) {}
            return;
          }
        }
        stopAudio();
        stopMiniPreview();
        const myEpoch = miniAudioEpoch;
        miniArtEl = artEl || null;
        const YT = await ensureYouTubeApi();
        if (myEpoch !== miniAudioEpoch || !$('#miniGame') || $('#miniGame').hidden) return;
        if (!YT || !document.contains(hostEl)) {
          if (typeof onFallback === 'function') onFallback();
          return;
        }
        hostEl.innerHTML = '';
        const slot = document.createElement('div');
        hostEl.appendChild(slot);
        const wantAuto = auto ? (settings.autoplay !== false) : true;
        miniYtId = ytId;
        let fellBack = false;
        const triggerFallback = () => {
          if (fellBack || myEpoch !== miniAudioEpoch) return;
          fellBack = true;
          destroyMiniYt();
          if (typeof onFallback === 'function') onFallback();
        };
        miniYtWatchdog = setTimeout(() => {
          if (!miniYtReady) triggerFallback();
        }, 6500);
        try {
          miniYtPlayer = new YT.Player(slot, {
            width: '100%',
            height: '100%',
            videoId: ytId,
            playerVars: {
              start: Math.max(0, Math.floor(Number(startSec) || 0)),
              autoplay: wantAuto ? 1 : 0,
              rel: 0,
              fs: 0,
              iv_load_policy: 3,
              modestbranding: 1,
              playsinline: 1,
              origin: location.origin
            },
            events: {
              onReady: (e) => {
                if (myEpoch !== miniAudioEpoch) { try { e.target.destroy(); } catch (err) {} return; }
                clearTimeout(miniYtWatchdog);
                miniYtReady = true;
                syncMiniVolume();
                if (wantAuto) {
                  try { e.target.playVideo(); } catch (err) {}
                }
              },
              onStateChange: (e) => {
                if (myEpoch !== miniAudioEpoch) return;
                const st = e.data;
                if (st === 1) {
                  miniYtPlaying = true;
                  if (miniArtEl) miniArtEl.dataset.playing = '1';
                  claimAudioFocus({
                    title: 'Lyric Guess',
                    artist: 'TuneUp',
                    onPlay: () => { try { if (miniYtPlayer && miniYtReady) miniYtPlayer.playVideo(); } catch (err) {} },
                    onPause: () => pauseMiniAudio()
                  });
                } else if (st === 2 || st === 0) {
                  miniYtPlaying = false;
                  if (miniArtEl) miniArtEl.dataset.playing = '0';
                  clearMediaSessionState('paused');
                }
              },
              onError: () => triggerFallback()
            }
          });
        } catch (e) {
          triggerFallback();
        }
      },
      playTrackPreview: async (trackId, artEl, opts) => {
        if (!catalogHydrated) await ensureSongsLoaded();
        const song = ALL.find((s) => String(s.trackId) === String(trackId));
        if (!song) return;
        const auto = !!(opts && opts.auto);
        const tid = String(trackId);
        // Toggle pause/resume seamlessly when tapping the art thumbnail (matching Artist Detective!)
        if (!auto && miniAudio && miniAudio.datasetTrack === tid && miniAudio.src) {
          if (!miniAudio.paused) {
            try { miniAudio.pause(); } catch (e) {}
            if (artEl) artEl.dataset.playing = '0';
            return;
          }
          stopAudio();
          miniArtEl = artEl || null;
          miniAudio.volume = S.muted ? 0 : S.vol;
          try {
            await miniAudio.play();
            if (artEl) artEl.dataset.playing = '1';
            claimAudioFocus({
              title: song.title || 'TuneUp',
              artist: song.artist || 'TuneUp',
              art: song.art || '',
              onPlay: () => { if (miniAudio && miniAudio.paused) miniAudio.play().catch(() => {}); },
              onPause: () => pauseMiniAudio()
            });
          } catch (e) {
            if (artEl) artEl.dataset.playing = '0';
          }
          return;
        }
        stopAudio();
        stopMiniPreview();
        const myEpoch = miniAudioEpoch;
        miniArtEl = artEl || null;
        try {
          const meta = await resolve(song);
          if (myEpoch !== miniAudioEpoch || !$('#miniGame') || $('#miniGame').hidden) return;
          if (!meta || !meta.preview) {
            if (artEl) artEl.dataset.playing = '0';
            if (!auto) toast(I18N ? tr('toastAudioUnavailable') : 'Preview unavailable');
            return;
          }
          if (!miniAudio) {
            miniAudio = new Audio();
            miniAudio.addEventListener('pause', () => {
              if (miniArtEl) miniArtEl.dataset.playing = '0';
              clearMediaSessionState('paused');
            });
            miniAudio.addEventListener('play', () => {
              if (miniArtEl) miniArtEl.dataset.playing = '1';
            });
          }
          miniAudio.datasetTrack = tid;
          miniAudio.src = meta.preview;
          miniAudio.currentTime = 0;
          miniAudio.volume = S.muted ? 0 : S.vol;
          miniAudio.onended = () => {
            try { miniAudio.currentTime = 0; } catch (e) {}
            if (miniArtEl) miniArtEl.dataset.playing = '0';
            clearMediaSessionState('paused');
          };
          await miniAudio.play();
          if (myEpoch === miniAudioEpoch && artEl) artEl.dataset.playing = '1';
          if (myEpoch === miniAudioEpoch) {
            claimAudioFocus({
              title: song.title || 'TuneUp',
              artist: song.artist || 'TuneUp',
              art: (meta && meta.art) || song.art || '',
              onPlay: () => { if (miniAudio && miniAudio.paused) miniAudio.play().catch(() => {}); },
              onPause: () => pauseMiniAudio()
            });
          }
        } catch (e) {
          if (artEl) artEl.dataset.playing = '0';
        }
      },
      pauseTrackSegment: () => { pauseMiniAudio(); },
      playTrackSegment: async (opts) => {
        const { trackId, startSec = 0, stopSec = null, forceSeek = false, artEl = null, onTime, onStop, onState, onBlocked, onError } = opts || {};
        if (!catalogHydrated) await ensureSongsLoaded();
        const tid = String(trackId || '');
        const song = ALL.find((s) => String(s.trackId) === tid);
        if (!song) { if (typeof onError === 'function') onError(); return; }
        stopAudio();
        destroyMiniYt();
        cancelMiniSeg();
        miniAudioEpoch++;
        const myEpoch = miniAudioEpoch;
        miniArtEl = artEl || null;
        miniSegOnState = typeof onState === 'function' ? onState : null;
        if (miniSegOnState) miniSegOnState('loading');
        try {
          const meta = await resolve(song);
          if (myEpoch !== miniAudioEpoch || !$('#miniGame') || $('#miniGame').hidden) return;
          if (!meta || !meta.preview) {
            if (artEl) artEl.dataset.playing = '0';
            if (miniSegOnState) miniSegOnState('error');
            if (typeof onError === 'function') onError();
            return;
          }
          if (!miniAudio) {
            miniAudio = new Audio();
            miniAudio.addEventListener('pause', () => {
              if (miniArtEl) miniArtEl.dataset.playing = '0';
              clearMediaSessionState('paused');
            });
            miniAudio.addEventListener('play', () => {
              if (miniArtEl) miniArtEl.dataset.playing = '1';
            });
          }
          const sameTrack = miniAudio.datasetTrack === tid && miniAudio.src === meta.preview;
          if (!sameTrack) {
            miniAudio.datasetTrack = tid;
            miniAudio.src = meta.preview;
            await new Promise((res, rej) => {
              let settled = false;
              const finish = (ok) => {
                if (settled) return;
                settled = true;
                miniAudio.removeEventListener('loadedmetadata', onMeta);
                miniAudio.removeEventListener('canplay', onMeta);
                miniAudio.removeEventListener('error', onErr);
                clearTimeout(wd);
                ok ? res() : rej(new Error('load'));
              };
              const onMeta = () => finish(true);
              const onErr = () => finish(false);
              const wd = setTimeout(() => finish(miniAudio.readyState >= 1), 8000);
              miniAudio.addEventListener('loadedmetadata', onMeta);
              miniAudio.addEventListener('canplay', onMeta);
              miniAudio.addEventListener('error', onErr);
              miniAudio.load();
            });
          }
          if (myEpoch !== miniAudioEpoch || !$('#miniGame') || $('#miniGame').hidden) return;
          const dur = Number.isFinite(miniAudio.duration) && miniAudio.duration > 0 ? miniAudio.duration : 30;
          const from = Math.max(0, Math.min(dur - 0.15, Number(startSec) || 0));
          const lim = (stopSec != null && Number.isFinite(Number(stopSec))) ? Math.max(from + 0.15, Math.min(dur, Number(stopSec))) : null;
          if (!sameTrack || forceSeek || Math.abs((miniAudio.currentTime || 0) - from) > 0.18) {
            miniAudio.currentTime = from;
          }
          miniAudio.volume = S.muted ? 0 : S.vol;
          miniSegStopSec = lim;
          miniAudio.onended = () => {
            if (myEpoch !== miniAudioEpoch) return;
            cancelMiniSeg('ended');
            if (artEl) artEl.dataset.playing = '0';
            clearMediaSessionState('paused');
            if (typeof onTime === 'function') onTime(dur);
          };
          if (miniAudio.paused) await miniAudio.play();
          if (myEpoch !== miniAudioEpoch || !$('#miniGame') || $('#miniGame').hidden) {
            try { miniAudio.pause(); } catch (e) {}
            return;
          }
          if (artEl) artEl.dataset.playing = '1';
          if (miniSegOnState) miniSegOnState('playing');
          claimAudioFocus({
            title: song.title || 'Finish the Lyric',
            artist: song.artist || 'TuneUp',
            art: (meta && meta.art) || song.art || '',
            onPlay: () => { if (miniAudio && miniAudio.paused && miniSegStopSec === null) miniAudio.play().catch(() => {}); },
            onPause: () => pauseMiniAudio()
          });
          const tick = () => {
            if (myEpoch !== miniAudioEpoch || !miniAudio || miniAudio.paused) {
              miniSegRaf = 0;
              return;
            }
            const cur = miniAudio.currentTime || 0;
            const baseVol = S.muted ? 0 : S.vol;
            if (lim !== null) {
              const left = lim - cur;
              if (left <= 0.015) {
                miniAudio.volume = baseVol;
                try { miniAudio.pause(); miniAudio.currentTime = lim; } catch (e) {}
                miniSegRaf = 0;
                miniSegStopSec = null;
                if (artEl) artEl.dataset.playing = '0';
                clearMediaSessionState('paused');
                if (typeof onTime === 'function') onTime(lim);
                if (miniSegOnState) miniSegOnState('stopped');
                if (typeof onStop === 'function') onStop(lim);
                return;
              }
              const fade = 0.045;
              miniAudio.volume = baseVol * (left < fade ? Math.max(0.05, left / fade) : 1);
            } else {
              miniAudio.volume = baseVol;
            }
            if (typeof onTime === 'function') onTime(cur);
            miniSegRaf = requestAnimationFrame(tick);
          };
          miniSegRaf = requestAnimationFrame(tick);
        } catch (e) {
          if (myEpoch !== miniAudioEpoch) return;
          cancelMiniSeg();
          if (artEl) artEl.dataset.playing = '0';
          const isAutoBlock = e && (e.name === 'NotAllowedError' || /user gesture|not allowed|interact/i.test(String(e.message || '')));
          if (isAutoBlock) {
            if (miniSegOnState) miniSegOnState('blocked');
            if (typeof onBlocked === 'function') onBlocked();
          } else {
            if (miniSegOnState) miniSegOnState('error');
            if (typeof onError === 'function') onError();
          }
        }
      },
      copyText: async (txt, evName, customToast) => {
        let copied = false;
        try { await navigator.clipboard.writeText(txt); copied = true; } catch (e) { copied = copyTextSync(txt); }
        toast(copied
          ? (customToast || (settings.lang === 'es' ? '¡Resultado diario copiado!' : 'Daily result copied!'))
          : (I18N ? tr('toastCopyFailed') : 'Copy failed'));
        if (copied && evName) trackActivity(evName, { mode: 'daily' });
        return copied;
      },
      syncRoute: (slug, title, replace) => syncRoute(slug || '', { title: title || lobbyTitle(), replace: !!replace }),
      norm: (s) => norm(s),
      findArtistTopTrack: (artistName) => {
        const target = norm(artistName);
        if (!target) return null;
        let best = null;
        for (let i = 0; i < ALL.length; i++) {
          const s = ALL[i];
          if (!s.trackId) continue;
          if (norm(s.artist) === target || norm(s.artist).startsWith(target + ' ')) {
            if (!best || (s.tier || 5) < (best.tier || 5)) best = s;
            if (best.tier === 1) break;
          }
        }
        return best;
      },
      toast: (msg) => toast(msg),
      shareScoreCard: (payload) => shareScoreCard(payload),
      unlockBadges: (ids) => unlockBadges(ids, true),
      syncBadges: (notify) => syncBadges(!!notify),
      isSfxOn: () => settings.sfx !== false,
      isAnimOn: () => settings.anim !== false,
      setAmbientArt: (url) => setAmbientArt(url),
      warmAmbientArt: (url) => warmAmbientArt(url),
      clearAmbientArt: () => clearAmbientArt(),
      getLang: () => settings.lang || 'en',
      getDay: () => (window.DailyGame ? window.DailyGame.day() : new Date().toISOString().slice(0, 10)),
      getRemaining: () => (window.DailyGame ? window.DailyGame.remaining() : '')
    });
  }

  onCatalogHydrate.push(() => {
    dailySearchList = null;
    classicTopArtists = null;
    if ($('#lobby') && !$('#lobby').hidden) {
      buildPool();
      UI.refreshLobby();
    }
  });
  setInterval(() => { if (!$('#lobby').hidden) refreshDaily(); }, 30000);
  if (!showIncomingChallenge()) applyDeepLink();
  if (typeof document !== 'undefined' && typeof document.querySelectorAll === 'function') {
    const warmCatalog = () => { if (!catalogHydrated) ensureSongsLoaded(); };
    const warmDuel = () => { warmCatalog(); ensureDuelDataLoaded(); };
    const warmHub = () => { warmCatalog(); ensureDailyHubDataLoaded(); };
    const bindWarm = (sel, fn) => {
      document.querySelectorAll(sel).forEach((el) => {
        if (el && typeof el.addEventListener === 'function') {
          el.addEventListener('pointerenter', fn, { once: true, passive: true });
          el.addEventListener('touchstart', fn, { once: true, passive: true });
        }
      });
    };
    bindWarm('#start', warmDuel);
    bindWarm('#openCustom', warmCatalog);
    bindWarm('#openDuel, #openArtistGame', warmDuel);
    bindWarm('#openDailyHub, [data-minigame]', warmHub);
    bindWarm('#openParty', () => { warmCatalog(); ensurePartyLoaded(); });
  }

  if (typeof window !== 'undefined') {
    window.TuneUpPartyBridge = {
      ensureSongsLoaded: () => ensureSongsLoaded(),
      getCatalog: () => ALL,
      searchSongs: (q, lim = 8) => searchIndex(q).slice(0, lim),
      resolveSong: (s) => resolve(s),
      fetchArtistSongs: (id) => fetchArtistSongs(id),
      searchArtists: (q) => searchArtists(q),
      popularArtists: () => POPULAR_ARTISTS.slice(0, 24),
      stopAllAudio: () => {
        stopAudio();
        if (stopDuel) stopDuel();
        if (stopArtistGame) stopArtistGame();
      },
      prepareLobbySwitch: () => {
        closeAll();
        stopAudio();
        if (stopDuel) stopDuel();
        if (stopArtistGame) stopArtistGame();
        clearAmbientArt();
        $('#lobby').hidden = true;
        $('#challengeIntro').hidden = true;
        $('#game').hidden = true;
        if ($('#duel')) $('#duel').hidden = true;
        if ($('#artistGame')) $('#artistGame').hidden = true;
        if ($('#dailyHub')) $('#dailyHub').hidden = true;
        if ($('#miniGame')) $('#miniGame').hidden = true;
      },
      showLobby: () => UI.lobby(),
      syncRoute: (slug, opts) => syncRoute(slug, opts || {}),
      siteUrl: () => siteUrl(),
      toast: (msg) => toast(msg),
      copyText: (txt, msg) => {
        navigator.clipboard.writeText(txt).then(() => toast(msg || 'Link copied!')).catch(() => {
          copyTextSync(txt);
          toast(msg || 'Link copied!');
        });
      },
      shareScoreCard: (payload) => shareScoreCard(payload),
      setAmbientArt: (url) => setAmbientArt(url),
      clearAmbientArt: () => clearAmbientArt(),
      getLang: () => settings.lang || 'en',
      getVol: () => (S.muted ? 0 : S.vol),
      playSfx: (name) => { if (typeof playSfx === 'function') playSfx(name); },
      norm: (s) => norm(s)
    };
  }
})();
