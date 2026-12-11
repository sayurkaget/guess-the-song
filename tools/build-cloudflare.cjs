/* Build a separate Pages bundle; the Netlify/GitHub source remains usable. */
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const output = process.env.OUT_DIR ? path.resolve(process.env.OUT_DIR) : path.join(root, 'dist');
const site = new URL(process.env.SITE_URL || 'https://tuneup.my.id');
if (site.protocol !== 'https:' || site.pathname !== '/' || site.search || site.hash) {
  throw new Error('SITE_URL must be an HTTPS site origin');
}
fs.rmSync(output, { recursive: true, force: true });
fs.mkdirSync(output, { recursive: true });
const files = ['index.html', 'styles.css', 'layout.css', 'site-guide.css', 'site-guide.js', 'app.js', 'songs.js', 'recordings.js',
  'daily.js', 'daily-pool-v1.js', 'presets.js', 'challenge.js', 'duel-streams-v1.js', 'duel.js', 'artist-game.js', 'daily-hub-data.js', 'daily-hub.js', 'mini-games.js', 'score-card.js', 'party.js', 'backup.js', 'badges.js', 'i18n.js', 'feedback.js', 'analytics.js',
  'app.webmanifest', 'sw.js', 'robots.txt', 'sitemap.xml', '_headers',
  'googlebc29a838b567dfc0.html',
  '7b4e9c2a1f8d4e60b3c5a9d1e2f48076.txt',
  'og-image.png',
  'favicon.ico', 'icon-32.png', 'icon-96.png', 'icon-180.png', 'icon-192.png', 'icon-512.png'];

let esbuild = null;
try { esbuild = require(path.join(root, '.cloudflare-tools/node_modules/esbuild')); } catch {}
const MINIFY_CSS = new Set(['styles.css', 'layout.css', 'site-guide.css']);
const MINIFY_JS = new Set([
  'app.js', 'mini-games.js', 'daily-hub-data.js', 'daily-hub.js',
  'duel-streams-v1.js', 'duel.js', 'artist-game.js', 'i18n.js',
  'score-card.js', 'party.js',
  'presets.js', 'badges.js', 'backup.js', 'feedback.js',
  'recordings.js', 'challenge.js', 'daily.js', 'site-guide.js'
]);

const shortHash = (buf) => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 8);
const assetHashes = new Map();
const buildOrder = [
  ...files.filter((f) => f !== 'app.js' && f !== 'index.html'),
  'app.js',
  'index.html'
];

let builtIndexHtml = '';
for (const file of buildOrder) {
  let contents = fs.readFileSync(path.join(root, file));
  if (/\.(html|xml|txt|js|css)$/.test(file)) {
    contents = contents.toString()
      .replaceAll('https://namethetrack.netlify.app', site.origin)
      .replaceAll('https://namethetrack.pages.dev', site.origin)
      .replaceAll('https://tuneup.pages.dev', site.origin)
      .replaceAll('https://tuneup.my.id', site.origin);
    if (file === 'app.js') {
      for (const lazy of ['duel-streams-v1.js', 'daily-hub-data.js', 'score-card.js', 'party.js']) {
        const h = assetHashes.get(lazy);
        if (h) contents = contents.replaceAll(`'${lazy}'`, `'${lazy}?v=${h}'`);
      }
    }
    if (file === 'index.html') {
      contents = contents
        .replace('action="/feedback-received.html" data-netlify="true"', 'action="/api/feedback" data-feedback-api="true"');
      for (const [asset, h] of assetHashes) {
        contents = contents
          .replaceAll(`href="${asset}"`, `href="${asset}?v=${h}"`)
          .replaceAll(`src="${asset}"`, `src="${asset}?v=${h}"`);
      }
      contents = contents
        .replace(/(\s(?:href|src))="(?!https?:|\/\/|\/|#|data:|mailto:)([^"]+)"/g, '$1="/$2"')
        .replace('register("sw.js"', 'register("/sw.js"');
      builtIndexHtml = contents;
    }
    if (file === 'analytics.js') contents = contents
      .replace(/location\.hostname === '[^']+'/, 'location.hostname === ' + JSON.stringify(site.hostname));
    if (file === 'sw.js') contents = contents.replace(/const CACHE = '[^']+'/, "const CACHE = 'gts-cf-v198-wave171-party-seo-cards'");
    if (esbuild && MINIFY_CSS.has(file)) {
      contents = esbuild.transformSync(contents, { loader: 'css', minify: true, legalComments: 'none' }).code;
    } else if (esbuild && MINIFY_JS.has(file)) {
      contents = esbuild.transformSync(contents, { loader: 'js', minify: true, target: 'es2020', legalComments: 'none' }).code;
    }
    if (/\.(css|js)$/.test(file) && file !== 'sw.js' && file !== 'songs.js') {
      assetHashes.set(file, shortHash(contents));
    }
  }
  fs.writeFileSync(path.join(output, file), contents);
}

/* Generate dedicated static SEO landing pages so Cloudflare Pages Pretty URLs
   serves /daily, /classic, /artist, /spotify, /duel, /artist-detective, and /id
   with HTTP 200, unique titles/descriptions, self-referencing canonicals,
   unique body copy, and mode/language-specific JSON-LD structured data. */
const escHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = (s) => escHtml(s).replace(/"/g, '&quot;');

const EN_FAQS = [
  ['Do I need an account?', 'No sign-up is needed. Open the game on your phone or computer and pick a mode, or paste any public Spotify, Apple Music, or YouTube playlist or album link to play your own tracks.'],
  ['What can I replay?', 'Classic, Custom Artist, Spotify, Apple Music & YouTube Playlists, Music Duel, Artist Detective Endless, and all 6 mini-games (Cover Pixel, MV Frame, Hair Peek, Fact or Cap, Lyric Guess, Finish the Lyric) can be played as often as you like. The Daily Challenge resets once per day.'],
  ['When is the next Daily?', 'Every day at 00:00 UTC worldwide, so everyone gets the same Daily at the exact same moment. Consecutive Daily completions build your streak; a missed day resets it.'],
  ['Can I challenge a friend?', 'Yes. After any song, 5-stage run, Music Duel, or Artist Detective round, tap Challenge your friend to copy a spoiler-free link with the exact same tracks or mystery artist.'],
  ['Where is my progress saved?', 'Your Daily progress, streaks, stats, and settings are saved in this browser. Open Settings -> Backup & transfer to copy a backup code and restore your progress on another browser or device.']
];

const ES_FAQS = [
  ['¿Necesito una cuenta?', 'No hace falta registrarse. Abre el juego en tu celular o computadora y elige un modo, o pega el enlace de cualquier playlist o álbum público de Spotify, Apple Music o YouTube para jugar con tus canciones.'],
  ['¿Qué puedo volver a jugar?', 'Clásico, Por Artista, Playlists de Spotify/Apple/YouTube, Duelo Musical, Detective de Artistas Sin fin y los 6 minijuegos (Cover Pixel, MV Frame, Hair Peek, Dato o Mito, Adivina la Letra, Completa la Letra) se pueden jugar todas las veces que quieras. El Desafío Diario (3 juegos /300 puntos) se renueva una vez al día.'],
  ['¿Cuándo sale el próximo Diario?', 'Todos los días a las 00:00 UTC en todo el mundo, para que todos reciban el mismo Diario al mismo tiempo. Completar Diarios seguidos aumenta tu racha; un día perdido la reinicia.'],
  ['¿Puedo retar a un amigo?', 'Sí. Al terminar cualquier canción, partida de 5 rondas, Duelo Musical, Detective de Artistas o minijuego, pulsa Retar a un amigo para copiar un enlace sin spoilers con exactamente las mismas canciones o artista.'],
  ['¿Dónde se guarda mi progreso?', 'Tu progreso diario, rachas, estadísticas, logros y ajustes se guardan en este navegador. Abre Ajustes -> Respaldo y transferencia para copiar un código y restaurarlo en otro navegador o dispositivo.']
];

function buildLdJson(origin, page) {
  const pageUrl = `${origin}/${page.slug}`;
  const isEs = page.lang === 'es';
  const faqs = isEs ? ES_FAQS : EN_FAQS;
  const graph = [
    {
      '@type': 'WebSite',
      '@id': `${origin}/#website`,
      name: 'TuneUp',
      alternateName: ['Tune Up', 'TuneUp Guess the Song', 'TuneUp Adivina la Canción'],
      url: `${origin}/`,
      inLanguage: ['en', 'es'],
      publisher: { '@id': `${origin}/#publisher` }
    },
    {
      '@type': 'Organization',
      '@id': `${origin}/#publisher`,
      name: 'TuneUp',
      url: `${origin}/`,
      logo: { '@type': 'ImageObject', url: `${origin}/icon-512.png`, width: 512, height: 512 }
    },
    {
      '@type': ['WebApplication', 'VideoGame'],
      name: page.title,
      url: pageUrl,
      applicationCategory: 'GameApplication',
      genre: isEs ? ['Juego Musical', 'Adivina la Canción', 'Trivia Musical'] : ['Music Game', 'Music Trivia', 'Guess the Song'],
      playMode: 'SinglePlayer',
      operatingSystem: 'Any (web browser)',
      inLanguage: isEs ? 'es' : 'en',
      offers: { '@type': 'Offer', price: '0', priceCurrency: isEs ? 'EUR' : 'USD' },
      description: page.description,
      isPartOf: { '@id': `${origin}/#website` }
    },
    {
      '@type': 'FAQPage',
      '@id': `${pageUrl}#faq`,
      mainEntity: faqs.map(([q, a]) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a }
      }))
    }
  ];
  return JSON.stringify({ '@context': 'https://schema.org', '@graph': graph });
}

const SEO_PAGES = [
  {
    slug: 'daily',
    lang: 'en',
    keepHreflang: false,
    title: 'Daily Music Challenge — 3 Random Games (/300) | TuneUp',
    description: "Spin today's free 3-game Daily Music Challenge in your browser. Play the same 3 random games as everyone else, score up to 300 pts, build streaks & browse past days.",
    imageAlt: 'TuneUp Daily Music Challenge — Spin 3 daily music games scored out of 300',
    aboutHeading: 'About Daily Challenge',
    aboutP1: 'TuneUp Daily Challenge gives every player the same 3-game lineup each day — spun from Song Guess, Music Duel, Artist Detective, Cover Pixel, MV Frame, Hair Peek, Fact or Cap, Lyric Guess, and Finish the Lyric. Earn up to 100 points per game for a /300 daily score.',
    aboutP2: 'Resets daily at 00:00 UTC worldwide. Compare your /300 score against today’s community histogram, keep your daily streak alive, or replay past days anytime in the 28-day Archive.'
  },
  {
    slug: 'classic',
    lang: 'en',
    keepHreflang: false,
    title: 'Classic Guess the Song Game — 33,700+ Songs (0.1s Clips) | TuneUp',
    description: 'Guess 5 songs from Easy to Impossible using 0.1s–15s clips across 33,700+ tracks. Filter by Pop, Rock, Hip-hop, R&B, Indie, Electronic & any era — free online.',
    imageAlt: 'TuneUp Classic — Free 5-stage guess the song game across 33,700+ tracks',
    aboutHeading: 'About Classic Mode',
    aboutP1: 'TuneUp Classic is a 5-stage guess the song gauntlet spanning over 33,700 tracks from before 2000 to the 2020s. Each run escalates from Easy global hits to Impossible deep cuts, starting with a 0.1s clip on every stage.',
    aboutP2: 'Filter by genre (Pop, Rock, Hip-hop, R&B/Soul, Electronic, Indie) and era, track win streaks, and challenge friends to play your exact 5-song run.'
  },
  {
    slug: 'artist',
    lang: 'en',
    keepHreflang: false,
    title: 'Guess Songs by Artist — Custom Artist Music Quiz | TuneUp',
    description: 'Pick any artist and guess 5 of their tracks from 0.1s audio clips. Free custom artist song quiz with instant search and spoiler-free friend challenges.',
    imageAlt: 'TuneUp By Artist — Custom artist music guessing game',
    aboutHeading: 'About By Artist Mode',
    aboutP1: 'Test how well you really know your favorite singer or band. Search any artist in TuneUp to generate an instant 5-song discography quiz with 0.1s–15s clips and smart fuzzy title search.',
    aboutP2: 'Play unlimited rounds for free with no account, unlock achievements, or send a spoiler-free challenge link with the exact same 5 tracks.'
  },
  {
    slug: 'spotify',
    lang: 'en',
    keepHreflang: false,
    title: 'Spotify, Apple Music & YouTube Playlist Guessing Game — TuneUp',
    description: 'Turn any public Spotify, Apple Music, or YouTube playlist into a free guess the song quiz. Paste a link, pick 5–500 rounds & challenge friends — no login.',
    imageAlt: 'TuneUp Playlist Quiz — Guess songs from Spotify, Apple Music & YouTube playlists',
    aboutHeading: 'About Playlist Quiz',
    aboutP1: 'Paste any public Spotify playlist, Spotify album, Apple Music playlist, or YouTube playlist link (or merge multiple links at once) to turn your own music into a 0.1s–15s guess the song game.',
    aboutP2: 'Choose 5, 10, 20, 50, All, or a custom round count, replay recent playlists in one tap, and share spoiler-free challenges — completely free with no login required.'
  },
  {
    slug: 'duel',
    lang: 'en',
    keepHreflang: false,
    title: 'Music Duel — Higher or Lower Spotify Streams & Release Year | TuneUp',
    description: 'Play free Music Duel online: guess which hit song has more Spotify streams or was released later. Listen to live audio previews, chase streaks & challenge friends.',
    imageAlt: 'TuneUp Music Duel — Higher or lower Spotify streams and release year game',
    aboutHeading: 'About Music Duel',
    aboutP1: 'Music Duel puts two iconic songs head to head in two endless decks: guess which track has Higher or Lower Spotify streams, or decide which song was released Earlier or Later.',
    aboutP2: 'Preview live audio on either card, push your high-score streak as far as you can, and copy a challenge link so friends face the exact same sequence of matchups.'
  },
  {
    slug: 'artist-detective',
    lang: 'en',
    keepHreflang: false,
    title: 'Artist Detective — Guess the Mystery Artist from 6 Clues | TuneUp',
    description: 'Deduce the mystery artist in 10 guesses using 6 clues: debut year, type, gender, genre, country & global rank across 530 artists. Free online music deduction game.',
    imageAlt: 'TuneUp Artist Detective — Guess the mystery artist from 6 clues across Top 530 roster',
    aboutHeading: 'About Artist Detective',
    aboutP1: 'Artist Detective is a free browser music deduction game spanning 530 global artists. Each guess reveals 6 color-coded clues: Debut Year, Solo/Group Type, Gender, Primary Genre, Country, and Global Rank (#1–#530).',
    aboutP2: 'Unlock clue and name hints when stuck, play endless rounds, unlock achievements, and challenge friends to solve your exact mystery artist.'
  },
  {
    slug: 'cover-pixel',
    lang: 'en',
    keepHreflang: false,
    title: 'Cover Pixel — Guess the Album from Pixelated Cover Art | TuneUp',
    description: 'Guess 280+ iconic albums from pixelated cover art that sharpens across 5 tries (6×6 to 46×46 px). Free online browser music game with instant audio previews.',
    imageAlt: 'TuneUp Cover Pixel — Guess the album from pixelated album cover art',
    aboutHeading: 'About Cover Pixel',
    aboutP1: 'Cover Pixel tests your visual music memory by starting with a 6×6 pixelated album cover and revealing sharper detail with every attempt across 5 tries.',
    aboutP2: 'Play unlimited free rounds anytime or spin Cover Pixel in the Daily Challenge.'
  },
  {
    slug: 'mv-frame',
    lang: 'en',
    keepHreflang: false,
    title: 'MV Frame — Guess the Song from Music Video Frames | TuneUp',
    description: 'Guess 280+ iconic songs from music video scenes across 5 tries, with release year & artist clues and instant audio previews. Free browser music game.',
    imageAlt: 'TuneUp MV Frame — Guess the song from music video frames',
    aboutHeading: 'About MV Frame',
    aboutP1: 'MV Frame shows 3 real music video frames one scene at a time, followed by Release Year, Genre, and Artist clues across 5 attempts.',
    aboutP2: 'Play unlimited free rounds anytime or spin MV Frame in the Daily Challenge.'
  },
  {
    slug: 'hair-peek',
    lang: 'en',
    keepHreflang: false,
    title: 'Hair Peek — Guess the Musician from Their Hairstyle | TuneUp',
    description: 'Identify 240+ global musicians starting from just their hairstyle. Skip to lower the curtain step by step across 5 tries — free online music game.',
    imageAlt: 'TuneUp Hair Peek — Guess famous musicians from their hairstyle',
    aboutHeading: 'About Hair Peek',
    aboutP1: 'Hair Peek starts with only the musician’s hair visible above the curtain and reveals more of the portrait with each skip across 5 attempts.',
    aboutP2: 'Features 240+ global music icons — play free rounds anytime or spin it in Daily Challenge.'
  },
  {
    slug: 'fact-or-cap',
    lang: 'en',
    keepHreflang: false,
    title: 'Music Fact or Cap — Music Trivia True or False Game | TuneUp',
    description: 'Test your music history knowledge with 250+ quick Fact or Cap trivia claims. Survive 3 lives in Endless mode or beat 5 daily claims — free in your browser.',
    imageAlt: 'TuneUp Music Fact or Cap — Music trivia game',
    aboutHeading: 'About Music Fact or Cap',
    aboutP1: 'Decide whether 250+ surprising music claims are real facts or total cap, with crisp explanations after every answer.',
    aboutP2: 'Chase high scores with 3 lives in Endless free play or earn up to 100 points in the Daily Challenge.'
  },
  {
    slug: 'lyric-guess',
    lang: 'en',
    keepHreflang: false,
    title: 'Lyric Guess — Guess the Song from 5 Lyric Lines | TuneUp',
    description: 'Identify 250+ hit songs starting from a single lyric line. Unlock up to 5 progressive lyric clues and listen straight from the synced lyric moment on reveal.',
    imageAlt: 'TuneUp Lyric Guess — Guess songs from progressive lyric clues',
    aboutHeading: 'About Lyric Guess',
    aboutP1: 'Lyric Guess gives you one famous lyric line at a time across 5 attempts — solve on line 1 or unlock more lyrics before listening to the official audio from the lyric start on reveal.',
    aboutP2: 'Play unlimited free rounds across 250+ songs or spin Lyric Guess in TuneUp’s Daily Challenge.'
  },
  {
    slug: 'finish-the-lyric',
    lang: 'en',
    keepHreflang: false,
    title: 'Finish the Lyric — Fill Missing Words When the Music Stops | TuneUp',
    description: 'Listen to hit songs with synced karaoke lyrics — the music suddenly stops right before each missing word! Type 3 missing words per song as the track resumes seamlessly.',
    imageAlt: 'TuneUp Finish the Lyric — Type missing words right when the song stops',
    aboutHeading: 'About Finish the Lyric',
    aboutP1: 'Finish the Lyric plays real hit songs with synchronized lyrics and cuts the music right before a missing word. Type the missing word to resume the song straight through the lyric and chain 3 blanks per round.',
    aboutP2: 'Play unlimited free rounds across 150+ iconic hits, challenge friends on the exact same song, or spin Finish the Lyric in TuneUp’s Daily Challenge.'
  },
  {
    slug: 'party',
    lang: 'en',
    keepHreflang: false,
    title: 'Live Music Party Rooms — Multiplayer Guess the Song Game | TuneUp',
    description: 'Host a free multiplayer guess the song party room in your browser. Share a 4-letter room code, race friends live on synchronized audio clips, and climb the live leaderboard.',
    imageAlt: 'TuneUp Live Party Rooms — Free multiplayer guess the song game with friends',
    aboutHeading: 'About Live Party Rooms',
    aboutP1: 'TuneUp Live Party turns guess the song into a real-time multiplayer showdown. Create a room in one tap, share your 4-letter room code or invite link, and listen to synchronized song clips together on phones or computers.',
    aboutP2: 'Faster correct guesses score more points on the live leaderboard. Choose any era, genre, or custom artist pack with zero sign-up required.'
  },
  {
    slug: 'es',
    lang: 'es',
    keepHreflang: true,
    title: 'TuneUp — Juego Gratis de Adivinar Canciones (Spotify, Diario y Duelo)',
    description: 'Juega gratis a adivinar canciones online sin cuenta. Escucha clips de 0,1 s en Desafío Diario, Clásico, Por Artista, Playlists de Spotify/Apple/YouTube, Duelo Musical y Detective de Artistas.',
    imageAlt: 'TuneUp — Juego gratis de adivinar canciones con clips de 0,1 s, Quiz de Spotify, Duelo Musical y Detective de Artistas',
    aboutHeading: 'Sobre TuneUp — Juego Gratis de Adivinar Canciones',
    aboutP1: 'TuneUp es un juego musical gratis directo en el navegador de tu celular o computadora sin registro. Pon a prueba tu oído adivinando canciones con clips de 0,1 s a 15 s en el Desafío Diario, modo Clásico (33.700+ canciones), Por Artista y quizzes de playlists de Spotify, Apple Music y YouTube.',
    aboutP2: 'Juega también Duelo Musical (compara streams de Spotify y año de lanzamiento), Detective de Artistas (descubre 530 artistas con 6 pistas) y 6 minijuegos: Cover Pixel, MV Frame, Hair Peek, Dato o Mito, Adivina la Letra y Completa la Letra.'
  }
];

function localizeEsStaticHtml(html) {
  let out = html
    .replace('<h2 id="dailyHubHeading">Daily Challenge</h2>', '<h2 id="dailyHubHeading">Desafío Diario</h2>')
    .replace('<span class="daily-done-badge" id="dailyHubBadge">3 games · /300</span>', '<span class="daily-done-badge" id="dailyHubBadge">3 juegos · /300</span>')
    .replace('<span class="daily-meta" id="dailyHubMeta">Spin 3 random music games · 300 pts max</span>', '<span class="daily-meta" id="dailyHubMeta">Gira 3 juegos musicales al azar · máx. 300 pts</span>')
    .replace('id="openDailyHub" type="button">Spin Daily</button>', 'id="openDailyHub" type="button">Girar Diario</button>')
    .replace('<span class="dh-kicker" id="dhKicker">DAILY CHALLENGE</span>', '<span class="dh-kicker" id="dhKicker">DESAFÍO DIARIO</span>')
    .replace('<h2 class="dh-title" id="dhTitle">Today\'s 3 Music Games</h2>', '<h2 class="dh-title" id="dhTitle">3 Juegos Musicales de Hoy</h2>')
    .replace('<p class="dh-sub" id="dhSub">Spin to reveal today\'s lineup — same 3 games for everyone.</p>', '<p class="dh-sub" id="dhSub">Gira para revelar los 3 juegos de hoy — iguales para todos.</p>')
    .replace('<span class="lbl">Spin Today\'s Games</span>', '<span class="lbl">Girar Juegos de Hoy</span>')
    .replace('<span id="dhNextLbl">Next daily in</span>', '<span id="dhNextLbl">Próximo diario en</span>')
    .replace('<span class="dh-kicker" id="dhDoneKicker">DAILY COMPLETE</span>', '<span class="dh-kicker" id="dhDoneKicker">DIARIO COMPLETADO</span>')
    .replace('<span class="lbl">Share result</span>', '<span class="lbl">Compartir resultado</span>')
    .replaceAll('<span class="lbl">Score card</span>', '<span class="lbl">Tarjeta PNG</span>')
    .replace('<h2 id="partyHubHeading">Live Party</h2>', '<h2 id="partyHubHeading">Sala en Vivo</h2>')
    .replace('<span class="mode-pill is-teal" id="partyHubBadge">Multiplayer</span>', '<span class="mode-pill is-teal" id="partyHubBadge">Multijugador</span>')
    .replace('<span class="daily-meta" id="partyHubMeta">Host a 4-letter room &amp; race friends on 0.1s clips live</span>', '<span class="daily-meta" id="partyHubMeta">Crea una sala de 4 letras y compite en vivo con clips de 0,1s</span>')
    .replace('id="openParty" type="button">Host or Join</button>', 'id="openParty" type="button">Crear o Unirse</button>')
    .replace('<h2 id="artistQuizzesTitle">Popular Artist Quizzes</h2>', '<h2 id="artistQuizzesTitle">Quizzes de Artistas Populares</h2>')
    .replace('<p class="browser-intro" id="artistQuizzesIntro">Jump straight into a 5-song 0.1s clip quiz for global music icons.</p>', '<p class="browser-intro" id="artistQuizzesIntro">Juega al instante un quiz de 5 canciones con clips de 0,1s de tus artistas favoritos.</p>')
    .replace('>Live Party</a>', '>Sala en Vivo</a>')
    .replace('<span class="lbl">Back to menu</span>', '<span class="lbl">Volver al menú</span>')
    .replace('<span id="dhBackLbl">Change mode</span>', '<span id="dhBackLbl">Cambiar modo</span>')
    .replace('<span id="dhArchiveLbl">Archive</span>', '<span id="dhArchiveLbl">Archivo</span>')
    .replace('<span id="mgBackLbl">Change mode</span>', '<span id="mgBackLbl">Cambiar modo</span>')
    .replace('<h2 id="moreGamesHeading">More Music Games</h2>', '<h2 id="moreGamesHeading">Más Juegos Musicales</h2>')
    .replace('<span class="more-games-sub" id="moreGamesSub">Free play anytime</span>', '<span class="more-games-sub" id="moreGamesSub">Juego libre siempre</span>')
    .replace('<b id="mgLblMv">MV Frame</b>', '<b id="mgLblMv">MV Frame</b>')
    .replace('<span id="mgSubMv">Music video</span>', '<span id="mgSubMv">Videoclip</span>')
    .replace('<b id="mgLblFact">Fact or Cap</b>', '<b id="mgLblFact">Dato o Mito</b>')
    .replace('<b id="mgLblLyric">Lyric Guess</b>', '<b id="mgLblLyric">Adivina la Letra</b>')
    .replace('<span id="mgSubLyric">5 lyric lines</span>', '<span id="mgSubLyric">5 versos</span>')
    .replace('<b id="mgLblFinish">Finish the Lyric</b>', '<b id="mgLblFinish">Completa la Letra</b>')
    .replace('<span id="mgSubFinish">Fill the blanks</span>', '<span id="mgSubFinish">Rellena el hueco</span>')
    .replace('<h2 id="dailyHeading">Daily Song</h2>', '<h2 id="dailyHeading">Canción del Día</h2>')
    .replace('<span class="daily-meta" id="dailySub">1 song · 5 tries</span>', '<span class="daily-meta" id="dailySub">1 canción · 5 intentos</span>')
    .replace('<h2 id="dailyArtistHeading">Daily Artist</h2>', '<h2 id="dailyArtistHeading">Artista del Día</h2>')
    .replace('<span class="daily-meta" id="dailyArtistSub">1 artist · 10 tries</span>', '<span class="daily-meta" id="dailyArtistSub">1 artista · 10 intentos</span>')
    .replaceAll('>Play daily</button>', '>Jugar diario</button>')
    .replace('<span class="mode-pill">5 stages</span>', '<span class="mode-pill">5 rondas</span>')
    .replace('<span class="lbl">By Artist</span>', '<span class="lbl">Por Artista</span>')
    .replace('<span class="lbl">Playlists</span>', '<span class="lbl">Playlists</span>')
    .replace('<span class="multi-lbl">All genres</span>', '<span class="multi-lbl">Todos los géneros</span>')
    .replace('<span class="multi-lbl">All eras</span>', '<span class="multi-lbl">Todas las épocas</span>')
    .replace('id="start">Start</button>', 'id="start">Empezar</button>')
    .replace('<b>Play your favorite artist</b>', '<b>Juega con tu artista favorito</b>')
    .replace('<span>Pick any artist &mdash; guess 5 of their tracks from 0.1s clips</span>', '<span>Elige cualquier artista &mdash; adivina 5 canciones con clips de 0,1 s</span>')
    .replace('Choose artist\n', 'Elegir artista\n')
    .replace('placeholder="Spotify, Apple, or YT link&hellip;"', 'placeholder="Enlace de Spotify, Apple o YT&hellip;"')
    .replace('id="loadSpotifyBtn" type="button">Play</button>', 'id="loadSpotifyBtn" type="button">Jugar</button>')
    .replace('<span class="spotify-rounds-lbl">Songs</span>', '<span class="spotify-rounds-lbl">Canciones</span>')
    .replace('>All</button>', '>Todas</button>')
    .replace('placeholder="Custom"', 'placeholder="Otro"')
    .replace('Paste Spotify, Apple Music, or YouTube playlist links (or Ctrl+A Spotify tracks)', 'Pega enlaces de playlists de Spotify, Apple Music o YouTube (o Ctrl+A de pistas de Spotify)')
    .replace('<span class="mode-pill is-gold">Higher or lower</span>', '<span class="mode-pill is-gold">Mayor o menor</span>')
    .replace('<p id="duelLobbySub">Spotify streams &amp; release year</p>', '<p id="duelLobbySub">Streams de Spotify y año de lanzamiento</p>')
    .replace('Play duel\n', 'Jugar duelo\n')
    .replace('<span class="mode-pill is-purple">Endless</span>', '<span class="mode-pill is-purple">Sin fin</span>')
    .replace('<p id="artistLobbySub">Deduce the mystery artist from 6 clues</p>', '<p id="artistLobbySub">Descubre al artista misterioso con 6 pistas</p>')
    .replace('Play artist\n', 'Jugar artista\n')
    .replace('id="leaveChallenge" type="button">Play Classic</button>', 'id="leaveChallenge" type="button">Jugar Clásico</button>')
    .replace('<span class="lbl">Stats</span>', '<span class="lbl">Estadísticas</span>')
    .replace('<span class="lbl">Settings</span>', '<span class="lbl">Ajustes</span>')
    .replace('<span class="lbl">Feedback</span>', '<span class="lbl">Comentarios</span>')
    .replace('<span class="lbl">All Classic</span>', '<span class="lbl">Todo Clásico</span>')
    .replace('<span class="lbl">Daily</span>', '<span class="lbl">Diario</span>')
    .replace('<span class="lbl">Artist</span>', '<span class="lbl">Artista</span>')
    .replace('<span class="lbl">Mini-Games</span>', '<span class="lbl">Minijuegos</span>')
    .replace('<span class="lbl">Achievements</span>', '<span class="lbl">Logros</span>')
    .replace('<h2 class="custom-h" id="customTitle">&#10022; Custom Game</h2>', '<h2 class="custom-h" id="customTitle">Elegir artista</h2>')
    .replace('<p class="custom-lbl">Play an artist</p>', '<p class="custom-lbl">Jugar con un artista</p>')
    .replace('<p class="custom-hint" id="customHint">Pick an artist &mdash; we pick 5 of their songs.</p>', '<p class="custom-hint" id="customHint">Elige un artista &mdash; seleccionamos 5 de sus canciones.</p>')
    .replace('<h2 id="musicBrowserTitle">Choose your music</h2>', '<h2 id="musicBrowserTitle">Elige tu música</h2>')
    .replace('<p class="browser-intro">A few shortcuts for your next Classic run.</p>', '<p class="browser-intro">Algunos accesos rápidos para tu próxima partida Clásica.</p>')
    .replace('<h3>Genres</h3>', '<h3>Géneros</h3>')
    .replace('<h3>Eras</h3>', '<h3>Épocas</h3>')
    .replace('data-guide-genre="lain">Other</button>', 'data-guide-genre="lain">Otros</button>')
    .replace('data-guide-era="old">Before 2000</button>', 'data-guide-era="old">Antes del 2000</button>')
    .replace('<p class="browser-note">Genre shortcuts include every era; era shortcuts include every genre. Combine both using the filters above.</p>', '<p class="browser-note">Los accesos de género incluyen todas las épocas; los de época incluyen todos los géneros. Combina ambos con los filtros de arriba.</p>')
    .replace('<h2 id="faqTitle">Good to know</h2>', '<h2 id="faqTitle">Información útil</h2>')
    .replace('>Daily Challenge</a>', '>Desafío Diario</a>')
    .replace('>Classic</a>', '>Clásico</a>')
    .replace('>By Artist</a>', '>Por Artista</a>')
    .replace('>Playlist Quiz</a>', '>Quiz de Playlist</a>')
    .replace('>Music Duel</a>', '>Duelo Musical</a>')
    .replace('>Artist Detective</a>', '>Detective de Artistas</a>')
    .replace('>Fact or Cap</a>', '>Dato o Mito</a>')
    .replace('>Lyric Guess</a>', '>Adivina la Letra</a>')
    .replace('>Finish the Lyric</a>', '>Completa la Letra</a>')
    .replace('<a href="/" hreflang="en" lang="en" data-mode-link="lang-en" aria-current="page">EN</a>', '<a href="/" hreflang="en" lang="en" data-mode-link="lang-en">EN</a>')
    .replace('<a href="/es" hreflang="es" lang="es" data-mode-link="lang-es">ES</a>', '<a href="/es" hreflang="es" lang="es" data-mode-link="lang-es" aria-current="page">ES</a>')
    .replace('Back to top <svg', 'Volver arriba <svg');

  const esFaqMarkup = ES_FAQS.map(([q, a]) => `      <details><summary>${escHtml(q)}</summary><p>${escHtml(a)}</p></details>`).join('\n');
  out = out.replace(
    /(<section class="guide-faq" aria-labelledby="faqTitle">\s*<h2 id="faqTitle">[^<]+<\/h2>\s*)([\s\S]*?)(\s*<\/section>)/,
    `$1${esFaqMarkup}$3`
  );
  return out;
}

for (const page of SEO_PAGES) {
  const pageUrl = `${site.origin}/${page.slug}`;
  let html = builtIndexHtml
    .replace('<html lang="en">', `<html lang="${page.lang}">`)
    .replace(/<title>[^<]*<\/title>/, `<title>${escHtml(page.title)}</title>`)
    .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escAttr(page.description)}">`)
    .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${pageUrl}">`)
    .replace(/<meta property="og:locale" content="[^"]*">/, `<meta property="og:locale" content="${page.lang === 'es' ? 'es_ES' : 'en_US'}">`)
    .replace(/<meta property="og:locale:alternate" content="[^"]*">/, `<meta property="og:locale:alternate" content="${page.lang === 'es' ? 'en_US' : 'es_ES'}">`)
    .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${pageUrl}">`)
    .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escAttr(page.title)}">`)
    .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escAttr(page.description)}">`)
    .replace(/<meta property="og:image:alt" content="[^"]*">/, `<meta property="og:image:alt" content="${escAttr(page.imageAlt)}">`)
    .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${escAttr(page.title)}">`)
    .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${escAttr(page.description)}">`)
    .replace(/<meta name="twitter:image:alt" content="[^"]*">/, `<meta name="twitter:image:alt" content="${escAttr(page.imageAlt)}">`)
    .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${buildLdJson(site.origin, page)}</script>`)
    .replace(
      /<section class="guide-about" aria-labelledby="aboutTitle">[\s\S]*?<\/section>/,
      `<section class="guide-about" aria-labelledby="aboutTitle">\n      <h2 id="aboutTitle">${escHtml(page.aboutHeading)}</h2>\n      <p>${escHtml(page.aboutP1)}</p>\n      <p>${escHtml(page.aboutP2)}</p>\n    </section>`
    );

  if (!page.keepHreflang) {
    html = html.replace(/\r?\n?<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g, '');
  }
  if (page.lang === 'es') {
    html = localizeEsStaticHtml(html);
  }
  // Ensure static assets load from origin root on subpages regardless of trailing slash.
  html = html
    .replace(/(\s(?:href|src))="(?!https?:|\/\/|\/|#|data:|mailto:)([^"]+)"/g, '$1="/$2"')
    .replace('register("sw.js"', 'register("/sw.js"');

  fs.writeFileSync(path.join(output, `${page.slug}.html`), html);
}

/* Build 100 programmatic global Artist Quiz SEO landing pages (/quiz/<slug>)
   from verified ArtistDetective + songs.js + POPULAR_ARTISTS (excluding local ID market). */
function buildArtistQuizPages() {
  const ctx = { window: {}, console };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'songs.js'), 'utf8'), ctx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'duel-streams-v1.js'), 'utf8'), ctx);
  vm.runInNewContext(fs.readFileSync(path.join(root, 'artist-game.js'), 'utf8'), ctx);
  const roster = ctx.window.ArtistDetective.buildRoster(ctx.window.SONGS, ctx.window.DUEL_STREAMS_V1);

  const rawApp = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
  const popMatch = rawApp.match(/const POPULAR_ARTISTS = (\[[\s\S]*?\]);/);
  const popArr = popMatch ? vm.runInNewContext(popMatch[1]) : [];
  const popIdByName = new Map(popArr.map((a) => [String(a.name || '').toLowerCase(), String(a.id)]));

  const counts = new Map();
  for (const s of ctx.window.SONGS) {
    const k = String(s[1] || '').toLowerCase();
    counts.set(k, (counts.get(k) || 0) + 1);
  }
  const slugOf = (n) => String(n || '').toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/&/g, 'and').replace(/['’ʼ`´.!?,]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');

  const picked = [];
  const seen = new Set();
  for (const a of roster) {
    if (a.country === 'Indonesia') continue;
    const slug = slugOf(a.name);
    if (!slug || seen.has(slug)) continue;
    const itunesId = popIdByName.get(a.name.toLowerCase()) || '';
    const localCnt = counts.get(a.name.toLowerCase()) || 0;
    if (!itunesId && localCnt < 5) continue;
    seen.add(slug);
    picked.push({
      slug,
      name: a.name,
      id: itunesId || ('local:' + a.name),
      genre: a.genre || 'Music',
      country: a.country || '',
      debut: a.debut || '',
      type: a.type || 'Artist',
      hit: a.topSong ? a.topSong.title : ''
    });
    if (picked.length >= 100) break;
  }

  // Expand crawlable directory links in built index.html & artist.html to all 100 global artists
  const fullLinksHtml = picked.map((a) =>
    `      <a href="/quiz/${escAttr(a.slug)}" data-artist-quiz="${escAttr(a.slug)}" data-artist-id="${escAttr(a.id)}" data-artist-name="${escAttr(a.name)}">${escHtml(a.name)}</a>`
  ).join('\n');
  const replaceDir = (srcHtml) => srcHtml.replace(
    /(<div class="artist-quiz-links" id="artistQuizLinks">)[\s\S]*?(<\/div>)/,
    `$1\n${fullLinksHtml}\n    $2`
  );
  builtIndexHtml = replaceDir(builtIndexHtml);
  fs.writeFileSync(path.join(output, 'index.html'), builtIndexHtml);
  const artistHtmlPath = path.join(output, 'artist.html');
  if (fs.existsSync(artistHtmlPath)) {
    fs.writeFileSync(artistHtmlPath, replaceDir(fs.readFileSync(artistHtmlPath, 'utf8')));
  }

  const quizDir = path.join(output, 'quiz');
  fs.mkdirSync(quizDir, { recursive: true });

  for (const a of picked) {
    const pageUrl = `${site.origin}/quiz/${a.slug}`;
    const title = `${a.name} Guess the Song Quiz (0.1s Clips) | TuneUp`;
    const hitClause = a.hit ? `, including hits like "${a.hit}"` : '';
    const description = `Play a free ${a.name} guess the song quiz in your browser. Identify 5 ${a.name} tracks from 0.1s to 15s audio clips${hitClause}, challenge friends, or host a live party room.`;
    const imageAlt = `${a.name} Guess the Song Quiz on TuneUp`;
    const aboutHeading = `About the ${a.name} Song Quiz`;
    const metaBits = [a.country, a.genre, a.debut ? `active since ${a.debut}` : ''].filter(Boolean).join(' · ');
    const aboutP1 = `Test how fast you can recognize ${a.name} songs (${metaBits}) from a split-second intro. Each round picks 5 studio tracks by ${a.name}${hitClause} and starts with a 0.1-second audio clip before unlocking 0.5s, 2s, 8s, and 15s clues.`;
    const aboutP2 = `Play unlimited ${a.name} quizzes for free with no login, send a spoiler-free 5-song challenge link to friends, or host a Live Party room to race friends in real time.`;

    const artistFaqs = [
      [`How do I play the ${a.name} song quiz?`, `Press Play to hear a 0.1-second clip of a ${a.name} song. Type your guess in the search box or tap Skip to unlock longer clips up to 15 seconds across 5 rounds.`],
      [`Is the ${a.name} quiz free?`, `Yes. TuneUp is 100% free in any mobile or desktop browser with no account or Spotify login required.`],
      [`Can I challenge friends on the same ${a.name} songs?`, `Yes. After finishing your 5-song ${a.name} run, tap Challenge your friend to copy a spoiler-free link with the exact same 5 tracks, or open Live Party to race friends in real time.`]
    ];
    const ldGraph = [
      {
        '@type': 'WebSite',
        '@id': `${site.origin}/#website`,
        name: 'TuneUp',
        url: `${site.origin}/`,
        inLanguage: ['en', 'es']
      },
      {
        '@type': ['WebApplication', 'VideoGame'],
        name: title,
        url: pageUrl,
        applicationCategory: 'GameApplication',
        genre: ['Music Game', 'Guess the Song', `${a.name} Quiz`, a.genre],
        playMode: ['SinglePlayer', 'MultiPlayer'],
        operatingSystem: 'Any (web browser)',
        inLanguage: 'en',
        offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
        description,
        isPartOf: { '@id': `${site.origin}/#website` }
      },
      {
        '@type': 'FAQPage',
        '@id': `${pageUrl}#faq`,
        mainEntity: artistFaqs.map(([q, ans]) => ({
          '@type': 'Question',
          name: q,
          acceptedAnswer: { '@type': 'Answer', text: ans }
        }))
      }
    ];
    const bootScript = `<script>window.__TUNEUP_ARTIST_QUIZ__=${JSON.stringify({ slug: a.slug, id: a.id, name: a.name }).replace(/</g, '\\u003c')};</script>\n<script src="/app.js`;

    let html = builtIndexHtml
      .replace(/<title>[^<]*<\/title>/, `<title>${escHtml(title)}</title>`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escAttr(description)}">`)
      .replace(/<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${pageUrl}">`)
      .replace(/<meta property="og:url" content="[^"]*">/, `<meta property="og:url" content="${pageUrl}">`)
      .replace(/<meta property="og:title" content="[^"]*">/, `<meta property="og:title" content="${escAttr(title)}">`)
      .replace(/<meta property="og:description" content="[^"]*">/, `<meta property="og:description" content="${escAttr(description)}">`)
      .replace(/<meta property="og:image:alt" content="[^"]*">/, `<meta property="og:image:alt" content="${escAttr(imageAlt)}">`)
      .replace(/<meta name="twitter:title" content="[^"]*">/, `<meta name="twitter:title" content="${escAttr(title)}">`)
      .replace(/<meta name="twitter:description" content="[^"]*">/, `<meta name="twitter:description" content="${escAttr(description)}">`)
      .replace(/<meta name="twitter:image:alt" content="[^"]*">/, `<meta name="twitter:image:alt" content="${escAttr(imageAlt)}">`)
      .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/, () => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': ldGraph })}</script>`)
      .replace(/\r?\n?<link rel="alternate" hreflang="[^"]+" href="[^"]+">/g, '')
      .replace(
        /<section class="guide-about" aria-labelledby="aboutTitle">[\s\S]*?<\/section>/,
        `<section class="guide-about" aria-labelledby="aboutTitle">\n      <h2 id="aboutTitle">${escHtml(aboutHeading)}</h2>\n      <p>${escHtml(aboutP1)}</p>\n      <p>${escHtml(aboutP2)}</p>\n    </section>`
      )
      .replace('<script src="/app.js', bootScript);

    fs.writeFileSync(path.join(quizDir, `${a.slug}.html`), html);
  }

  // Enrich dist/sitemap.xml with /party + all 100 /quiz/<slug> pages
  const smPath = path.join(output, 'sitemap.xml');
  let sm = fs.readFileSync(smPath, 'utf8');
  const todayIso = '2026-12-11';
  const extraUrls = [];
  if (!sm.includes(`${site.origin}/party</loc>`)) {
    extraUrls.push(`  <url>\n    <loc>${site.origin}/party</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>weekly</changefreq>\n    <priority>0.9</priority>\n  </url>`);
  }
  for (const a of picked) {
    extraUrls.push(`  <url>\n    <loc>${site.origin}/quiz/${a.slug}</loc>\n    <lastmod>${todayIso}</lastmod>\n    <changefreq>monthly</changefreq>\n    <priority>0.7</priority>\n  </url>`);
  }
  sm = sm.replace('</urlset>', `${extraUrls.join('\n')}\n</urlset>`);
  fs.writeFileSync(smPath, sm);
  return picked.length;
}
const artistQuizCount = buildArtistQuizPages();

fs.mkdirSync(path.join(output, 'fonts'), { recursive: true });
for (const font of ['CabinetGrotesk-Variable.woff2', 'GeneralSans-Variable.woff2', 'Unbounded-Bold.woff2']) {
  fs.copyFileSync(path.join(root, 'fonts', font), path.join(output, 'fonts', font));
}
if (fs.existsSync(path.join(root, 'mv-frames'))) {
  fs.cpSync(path.join(root, 'mv-frames'), path.join(output, 'mv-frames'), { recursive: true });
}
const staticAssetExcludes = [
  '/fonts/*',
  '/mv-frames/*',
  ...files
    .filter((f) => /\.(css|js|png|ico|webmanifest)$/.test(f))
    .map((f) => `/${f}`)
];
fs.writeFileSync(path.join(output, '_routes.json'), JSON.stringify({
  version: 1,
  include: ['/*'],
  exclude: staticAssetExcludes
}));
console.log(`Built Cloudflare Pages assets + ${SEO_PAGES.length} SEO landing pages + ${artistQuizCount} Artist Quiz pages for ${site.origin}`);
