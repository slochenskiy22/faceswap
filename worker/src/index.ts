export interface Env {
  REPLICATE_API_TOKEN: string;
  REPLICATE_MODEL_VERSION: string;
  ALLOWED_ORIGIN: string;
  INPUT_TARGET_KEY: string;
  INPUT_SWAP_KEY: string;
}

const MAX = 10 * 1024 * 1024;
const RL_MAX = 6; // swaps per minute per IP (best effort, per instance)
const hits = new Map<string, number[]>();

const cors = (env: Env) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
});

const json = (env: Env, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(env), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Check real image type by magic bytes, not by the client-supplied MIME
function mimeOf(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

function dataUri(b: Uint8Array, mime: string): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return `data:${mime};base64,${btoa(s)}`;
}

function limited(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > RL_MAX;
}

const rep = (env: Env, path: string, init: RequestInit = {}) =>
  fetch('https://api.replicate.com/v1' + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.REPLICATE_API_TOKEN}`, 'Content-Type': 'application/json' },
  });

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    if (req.headers.get('Origin') && req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json(env, { error: 'internal' }, 403);

    if (req.method === 'POST' && url.pathname === '/api/swap') {
      if (limited(req.headers.get('CF-Connecting-IP') || 'x')) return json(env, { error: 'rate_limited' }, 429);
      if (Number(req.headers.get('Content-Length') || 0) > 2 * MAX + 65536) return json(env, { error: 'file_too_large' }, 413);
      const fd = await req.formData().catch(() => null);
      if (!fd) return json(env, { error: 'bad_format' }, 400);
      if (fd.get('consent') !== 'true') return json(env, { error: 'consent_required' }, 400);
      const uris: string[] = [];
      for (const k of ['photo', 'donor']) {
        const f = fd.get(k);
        if (!(f instanceof File)) return json(env, { error: 'bad_format' }, 400);
        if (f.size > MAX) return json(env, { error: 'file_too_large' }, 413);
        const b = new Uint8Array(await f.arrayBuffer());
        const m = mimeOf(b);
        if (!m) return json(env, { error: 'bad_format' }, 415);
        uris.push(dataUri(b, m));
      }
      const r = await rep(env, '/predictions', {
        method: 'POST',
        body: JSON.stringify({ version: env.REPLICATE_MODEL_VERSION, input: { [env.INPUT_TARGET_KEY]: uris[0], [env.INPUT_SWAP_KEY]: uris[1] } }),
      });
      if (!r.ok) {
        // TEMPORARY debug: expose Replicate status and message (remove once everything works)
        const detail = (await r.text().catch(() => '')).slice(0, 400);
        console.error('replicate_error', r.status, detail);
        return json(env, { error: 'internal', replicate_status: r.status, detail }, 502);
      }
      const p: any = await r.json();
      return json(env, { job_id: p.id });
    }

    const m = url.pathname.match(/^\/api\/jobs\/([a-z0-9]+)(\/result)?$/i);
    if (m) {
      const id = m[1];
      if (req.method === 'DELETE') {
        await rep(env, `/predictions/${id}/cancel`, { method: 'POST' });
        return json(env, { ok: true });
      }
      const r = await rep(env, `/predictions/${id}`);
      if (!r.ok) return json(env, { error: 'not_found' }, 404);
      const p: any = await r.json();
      const out = Array.isArray(p.output) ? p.output[0] : p.output;

      if (m[2]) {
        // Stream the result through the proxy; only Replicate delivery hosts are allowed (SSRF guard)
        if (p.status !== 'succeeded' || typeof out !== 'string') return json(env, { error: 'not_found' }, 404);
        const host = new URL(out).hostname;
        if (!host.endsWith('replicate.delivery')) return json(env, { error: 'internal' }, 502);
        const img = await fetch(out);
        return new Response(img.body, { headers: { ...cors(env), 'Content-Type': img.headers.get('Content-Type') || 'image/png', 'Cache-Control': 'no-store' } });
      }

      if (p.status === 'succeeded') return json(env, { status: 'done', progress: 100 });
      if (p.status === 'failed' || p.status === 'canceled') return json(env, { status: 'error', progress: 0, error: /nsfw|safety|sensitive/i.test(String(p.error)) ? 'nsfw' : 'internal' });
      return json(env, { status: 'processing', progress: p.status === 'starting' ? 20 : 60 });
    }
    return json(env, { error: 'not_found' }, 404);
  },
};
