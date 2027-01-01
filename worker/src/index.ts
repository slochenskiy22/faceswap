export interface Env {
  WAVESPEED_API_KEY: string;
  ALLOWED_ORIGIN: string;
  ACCESS_CODE?: string;
  MAX_COST_USD?: string;
}

const MAX = 10 * 1024 * 1024;
const VMAX = 30 * 1024 * 1024;
const RMAX = 25 * 1024 * 1024; // max size of one reference image
const RTOTAL = 60 * 1024 * 1024; // max total request size for references (Worker memory limit)
const MAXREF = 10; // max reference images per cartoon
const MAXD = 30; // max seconds for generated cartoons
const MAXP = 5000; // max characters in the scene description
const PRICE: Record<string, number> = { '480p': 0.072, '720p': 0.144, '1080p': 0.288 }; // USD per second, Seedance 2.6 Flash
const DEFAULT_MAX_COST = 3; // USD per request unless MAX_COST_USD is set
const RL_MAX = 6; // requests per minute per IP (best effort, per instance)
const hits = new Map<string, number[]>();
const cartoonHits = new Map<string, number[]>();
const API = 'https://api.wavespeed.ai/api/v3';
const EXT: Record<string, string> = {
  'image/png': 'png', 'image/webp': 'webp', 'image/jpeg': 'jpg',
  'video/mp4': 'mp4', 'video/quicktime': 'mov', 'video/webm': 'webm',
};
const STYLES: Record<string, string> = {
  cartoon3d: 'Polished 3D animated family cartoon, expressive characters, soft cinematic lighting, vivid colors',
  classic2d: 'Classic hand-drawn 2D cartoon, bold outlines, flat bright colors, smooth traditional animation',
  anime: 'Anime-style animation, dynamic camera, painterly backgrounds, expressive eyes',
  clay: 'Stop-motion claymation, handmade clay textures, warm lighting, charming imperfections',
};

const cors = (env: Env) => ({
  'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
  'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Vary': 'Origin',
});

const json = (env: Env, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors(env), 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

// Check real file type by magic bytes, not by the client-supplied MIME
function mimeOf(b: Uint8Array): string | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

function videoMimeOf(b: Uint8Array): string | null {
  if (b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return b[8] === 0x71 && b[9] === 0x74 ? 'video/quicktime' : 'video/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'video/webm';
  return null;
}

function limited(ip: string): boolean {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > RL_MAX;
}

// Stricter limit for expensive text-to-video jobs: max N per window per IP (best effort, per instance)
function limitedCartoon(ip: string, max: number, windowMs: number): boolean {
  const now = Date.now();
  const arr = (cartoonHits.get(ip) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  cartoonHits.set(ip, arr);
  return arr.length > max;
}

const ws = (env: Env, path: string, init: RequestInit = {}) =>
  fetch(API + path, {
    ...init,
    headers: { Authorization: `Bearer ${env.WAVESPEED_API_KEY}`, ...((init.headers as Record<string, string>) || {}) },
  });

// Upload bytes to WaveSpeed storage and return a download URL
async function upload(env: Env, b: Uint8Array | Blob, mime: string): Promise<{ url?: string; status?: number; detail?: string }> {
  const ext = EXT[mime] || 'bin';
  const r = await ws(env, `/media/upload/binary?ext=${ext}`, {
    method: 'POST',
    headers: { 'Content-Type': mime, file: `upload.${ext}` },
    body: b,
  });
  const text = await r.text().catch(() => '');
  if (!r.ok) return { status: r.status, detail: text.slice(0, 400) };
  let j: any = {};
  try { j = JSON.parse(text); } catch { /* ignore */ }
  const url = j?.data?.download_url ?? j?.download_url;
  if (typeof url !== 'string') return { status: r.status, detail: text.slice(0, 400) };
  return { url };
}

// Submit a prediction and return the job response (TEMPORARY debug details on errors)
async function submit(env: Env, model: string, input: Record<string, unknown>): Promise<Response> {
  const r = await ws(env, `/${model}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  const text = await r.text().catch(() => '');
  if (!r.ok) {
    console.error('wavespeed_error', r.status, text.slice(0, 400));
    return json(env, { error: 'internal', stage: 'submit', wavespeed_status: r.status, detail: text.slice(0, 400) }, 502);
  }
  let p: any = {};
  try { p = JSON.parse(text); } catch { /* ignore */ }
  const task = p.data ?? p;
  if (!task.id) return json(env, { error: 'internal', stage: 'submit', detail: text.slice(0, 400) }, 502);
  return json(env, { job_id: task.id });
}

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

      const urls: string[] = [];
      for (const k of ['photo', 'donor']) {
        const f = fd.get(k);
        if (!(f instanceof File)) return json(env, { error: 'bad_format' }, 400);
        if (f.size > MAX) return json(env, { error: 'file_too_large' }, 413);
        const b = new Uint8Array(await f.arrayBuffer());
        const m = mimeOf(b);
        if (!m) return json(env, { error: 'bad_format' }, 415);
        const up = await upload(env, b, m);
        if (!up.url) {
          console.error('wavespeed_upload_error', up.status, up.detail);
          return json(env, { error: 'internal', stage: 'upload', wavespeed_status: up.status, detail: up.detail }, 502);
        }
        urls.push(up.url);
      }
      // photo = image to edit, donor = face that is placed onto it
      return submit(env, 'wavespeed-ai/image-face-swap', { image: urls[0], face_image: urls[1], target_index: 0, target_gender: 'all', output_format: 'jpeg' });
    }

    if (req.method === 'POST' && url.pathname === '/api/video-swap') {
      if (limited(req.headers.get('CF-Connecting-IP') || 'x')) return json(env, { error: 'rate_limited' }, 429);
      if (Number(req.headers.get('Content-Length') || 0) > VMAX + MAX + 65536) return json(env, { error: 'video_too_large' }, 413);
      const fd = await req.formData().catch(() => null);
      if (!fd) return json(env, { error: 'bad_video' }, 400);
      if (fd.get('consent') !== 'true') return json(env, { error: 'consent_required' }, 400);
      const v = fd.get('video');
      const c = fd.get('character');
      if (!(v instanceof File) || !(c instanceof File)) return json(env, { error: 'bad_video' }, 400);
      if (v.size > VMAX) return json(env, { error: 'video_too_large' }, 413);
      if (c.size > MAX) return json(env, { error: 'file_too_large' }, 413);
      const vm = videoMimeOf(new Uint8Array(await v.slice(0, 16).arrayBuffer()));
      const cm = mimeOf(new Uint8Array(await c.slice(0, 16).arrayBuffer()));
      if (!vm) return json(env, { error: 'bad_video' }, 415);
      if (!cm) return json(env, { error: 'bad_format' }, 415);

      const vu = await upload(env, v, vm);
      if (!vu.url) {
        console.error('wavespeed_upload_error', vu.status, vu.detail);
        return json(env, { error: 'internal', stage: 'upload_video', wavespeed_status: vu.status, detail: vu.detail }, 502);
      }
      const cu = await upload(env, new Uint8Array(await c.arrayBuffer()), cm);
      if (!cu.url) {
        console.error('wavespeed_upload_error', cu.status, cu.detail);
        return json(env, { error: 'internal', stage: 'upload_image', wavespeed_status: cu.status, detail: cu.detail }, 502);
      }
      return submit(env, 'wavespeed-ai/openjutsu/character-swap', { video: vu.url, images: [cu.url], resolution: '480p' });
    }

    if (req.method === 'POST' && url.pathname === '/api/cartoon') {
      const ip = req.headers.get('CF-Connecting-IP') || 'x';
      if (limitedCartoon(ip, 3, 3600000)) return json(env, { error: 'rate_limited' }, 429);
      if (Number(req.headers.get('Content-Length') || 0) > RTOTAL + 100000) return json(env, { error: 'file_too_large' }, 413);
      const fd = await req.formData().catch(() => null);
      if (!fd) return json(env, { error: 'bad_prompt' }, 400);
      if (fd.get('consent') !== 'true') return json(env, { error: 'consent_required' }, 400);
      if (env.ACCESS_CODE && fd.get('code') !== env.ACCESS_CODE) return json(env, { error: 'access_denied' }, 403);
      const prompt = String(fd.get('prompt') ?? '').trim();
      if (prompt.length < 5 || prompt.length > MAXP) return json(env, { error: 'bad_prompt' }, 400);
      const d = Math.round(Number(fd.get('duration')));
      const duration = d >= 4 && d <= MAXD ? d : 5;
      const rs = String(fd.get('resolution') ?? '');
      const resolution = Object.prototype.hasOwnProperty.call(PRICE, rs) ? rs : '480p';
      const maxCost = Number(env.MAX_COST_USD) > 0 ? Number(env.MAX_COST_USD) : DEFAULT_MAX_COST;
      if (PRICE[resolution] * duration > maxCost + 1e-9) return json(env, { error: 'too_expensive' }, 400);
      const ar = String(fd.get('aspect_ratio') ?? '');
      const aspect = ['16:9', '9:16', '1:1'].includes(ar) ? ar : '16:9';
      const sk = String(fd.get('style') ?? '');
      const style = Object.prototype.hasOwnProperty.call(STYLES, sk) ? STYLES[sk] : STYLES.cartoon3d;

      // Spoken line: Seedance reads exact speech in curly braces; language must be named
      const dialogue = String(fd.get('dialogue') ?? '').replace(/[{}]/g, '').trim().slice(0, 600);
      const lang = fd.get('speech_lang') === 'en' ? 'English' : 'Russian';
      const speech = dialogue
        ? ` The character speaks in ${lang}. Spoken line in ${lang}, exact words: {${dialogue}}. One speaker, clear natural ${lang} voice, lips synchronized to the words, no singing, no subtitles, no on-screen text.`
        : '';
      const audio = dialogue ? true : fd.get('audio') !== 'false';

      const files = fd.getAll('refs').filter((f): f is File => f instanceof File);
      if (files.length > MAXREF) return json(env, { error: 'too_many_refs' }, 400);
      if (files.reduce((s, f) => s + f.size, 0) > RTOTAL) return json(env, { error: 'total_too_large' }, 413);
      const refUrls: string[] = [];
      for (const f of files) {
        if (f.size > RMAX) return json(env, { error: 'file_too_large' }, 413);
        const m = mimeOf(new Uint8Array(await f.slice(0, 16).arrayBuffer()));
        if (!m) return json(env, { error: 'bad_format' }, 415);
        const up = await upload(env, f, m);
        if (!up.url) {
          console.error('wavespeed_upload_error', up.status, up.detail);
          return json(env, { error: 'internal', stage: 'upload_ref', wavespeed_status: up.status, detail: up.detail }, 502);
        }
        refUrls.push(up.url);
      }

      if (refUrls.length === 0) {
        return submit(env, 'bytedance/seedance-2.6-flash/text-to-video', {
          prompt: `${style}. ${prompt}${speech}`,
          aspect_ratio: aspect, duration, resolution, generate_audio: audio,
        });
      }
      const tags = refUrls.map((_, i) => `@Image ${i + 1}`).join(', ');
      return submit(env, 'bytedance/seedance-2.6-flash/reference-to-video', {
        prompt: `${style}. ${prompt} Use ${tags} as visual references for the characters, objects and overall look.${speech}`,
        reference_images: refUrls,
        aspect_ratio: aspect, duration, resolution, generate_audio: audio,
      });
    }

    const m = url.pathname.match(/^\/api\/jobs\/([A-Za-z0-9_-]+)(\/result)?$/);
    if (m) {
      const id = m[1];
      if (req.method === 'DELETE') return json(env, { ok: true });
      const r = await ws(env, `/predictions/${id}/result`);
      if (!r.ok) return json(env, { error: 'not_found' }, 404);
      const body: any = await r.json().catch(() => ({}));
      const d = body.data ?? body;
      const out = Array.isArray(d.outputs) ? d.outputs[0] : undefined;

      if (m[2]) {
        // Stream the result through the proxy (URL comes from the WaveSpeed API response, https only)
        if (d.status !== 'completed' || typeof out !== 'string') return json(env, { error: 'not_found' }, 404);
        if (new URL(out).protocol !== 'https:') return json(env, { error: 'internal' }, 502);
        const img = await fetch(out);
        if (!img.ok) return json(env, { error: 'internal' }, 502);
        return new Response(img.body, { headers: { ...cors(env), 'Content-Type': img.headers.get('Content-Type') || 'application/octet-stream', 'Cache-Control': 'no-store' } });
      }

      if (d.status === 'completed') return json(env, { status: 'done', progress: 100 });
      if (['failed', 'cancelled', 'timeout', 'deleted'].includes(d.status)) {
        return json(env, { status: 'error', progress: 0, error: /nsfw|safety|sensitive|moderation/i.test(String(d.error)) ? 'nsfw' : 'internal' });
      }
      return json(env, { status: 'processing', progress: d.status === 'created' ? 20 : 60 });
    }
    return json(env, { error: 'not_found' }, 404);
  },
};
