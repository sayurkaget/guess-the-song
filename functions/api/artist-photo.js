/* Lightweight artist profile photo resolver for dynamic Custom Artist search.
 * Resolves real artist profile photos (not album covers) for artists outside the
 * built-in 530-artist Spotify roster, with 7-day edge caching. */

const norm = (s) => String(s || '')
  .toLowerCase()
  .normalize('NFD')
  .replace(/\p{M}/gu, '')
  .replace(/['’ʼ`´.!?,]/g, '')
  .replace(/&/g, 'and')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

function matchesName(target, cand) {
  const a = norm(target);
  const b = norm(cand);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.replace(/^the /, '') === b.replace(/^the /, '')) return true;
  if (a.replace(/ /g, '') === b.replace(/ /g, '')) return true;
  return false;
}

async function lookupArtistPhoto(name) {
  try {
    const res = await fetch(
      'https://api.deezer.com/search/artist?q=' + encodeURIComponent(name) + '&limit=5',
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return '';
    const data = await res.json();
    const list = Array.isArray(data?.data) ? data.data : [];
    for (const item of list) {
      if (!matchesName(name, item?.name)) continue;
      const pic = item?.picture_medium || item?.picture_big || '';
      const m = pic.match(/\/images\/artist\/([a-f0-9]{16,})\//i);
      if (m) return `https://cdn-images.dzcdn.net/images/artist/${m[1]}/250x250-000000-80-0-0.jpg`;
    }
  } catch {}
  return '';
}

export async function onRequestGet({ request }) {
  const url = new URL(request.url);
  const raw = String(url.searchParams.get('names') || '').trim();
  if (!raw) {
    return Response.json({ photos: {} }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }
  const names = [...new Set(
    raw.split('|')
      .map((s) => s.trim().slice(0, 80))
      .filter((s) => s.length >= 1)
  )].slice(0, 6);

  if (!names.length) {
    return Response.json({ photos: {} }, { status: 400, headers: { 'Cache-Control': 'no-store' } });
  }

  const pairs = await Promise.all(
    names.map(async (name) => [name, await lookupArtistPhoto(name)])
  );
  const photos = {};
  for (const [k, v] of pairs) {
    if (k && v) photos[k] = v;
  }
  return Response.json({ photos }, {
    headers: { 'Cache-Control': 'public, max-age=604800' }
  });
}
