/* Proxy WebSocket & HTTP room status requests to the PartyRoom Durable Object
   hosted by the tuneup-party Worker. */

export async function onRequest(context) {
  const rawCode = String((context.params && context.params.code) || '')
    .trim()
    .toUpperCase();
  if (!/^[A-Z0-9]{4,6}$/.test(rawCode)) {
    return Response.json({ ok: false, error: 'Invalid room code' }, {
      status: 400,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
  const ns = context.env && context.env.PARTY_ROOMS;
  if (!ns || typeof ns.getByName !== 'function') {
    if (ns && typeof ns.idFromName === 'function') {
      const id = ns.idFromName(rawCode);
      const stub = ns.get(id);
      const u = new URL(context.request.url);
      u.searchParams.set('code', rawCode);
      return stub.fetch(new Request(u.toString(), context.request));
    }
    return Response.json({ ok: false, error: 'Party service unavailable' }, {
      status: 503,
      headers: { 'Cache-Control': 'no-store' }
    });
  }
  const stub = ns.getByName(rawCode);
  const u = new URL(context.request.url);
  u.searchParams.set('code', rawCode);
  return stub.fetch(new Request(u.toString(), context.request));
}
