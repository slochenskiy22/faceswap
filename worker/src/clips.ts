import previous, { Env } from './index';
import { uploadClip } from './clip-upload';
const API = 'https://api.wavespeed.ai/api/v3';
const attempts = new Map<string, number[]>();
const headers = (e: Env) => ({ 'Access-Control-Allow-Origin': e.ALLOWED_ORIGIN, 'Vary': 'Origin', 'Cache-Control': 'no-store', 'Content-Type': 'application/json' });
const answer = (e: Env, body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: headers(e) });
async function request(e: Env, path: string, init: RequestInit = {}) {
  const r = await fetch(API + path, { ...init, headers: { Authorization: `Bearer ${e.WAVESPEED_API_KEY}`, ...init.headers } });
  const j: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`WaveSpeed ${r.status}: ${String(j.message || j.error || 'request failed').slice(0, 250)}`);
  return j.data ?? j;
}
function source(value: unknown): string {
  const u = new URL(String(value));
  if (u.protocol !== 'https:' || u.username || u.password || !/\.(mp4|mov|webm)$/i.test(u.pathname)) throw new Error('Нужна прямая HTTPS-ссылка на MP4, MOV или WEBM, не страница YouTube/Instagram.');
  return u.href;
}
export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (new URL(req.url).pathname === '/api/clips/upload') return uploadClip(req, env);
    if (new URL(req.url).pathname !== '/api/clips') return previous.fetch(req, env);
    if (req.method === 'OPTIONS') return previous.fetch(req, env);
    if (req.method !== 'POST') return answer(env, { error: 'method_not_allowed' }, 405);
    if (req.headers.get('Origin') && req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return answer(env, { error: 'Forbidden' }, 403);
    try {
      if (Number(req.headers.get('Content-Length') || 0) > 30 * 1024 * 1024 + 65536) return answer(env, { error: 'Для больших файлов обновите страницу: новая загрузка поддерживает до 100 МБ' }, 413);
      const fd = await req.formData();
      if (env.ACCESS_CODE && fd.get('code') !== env.ACCESS_CODE) return answer(env, { error: 'Неверный код доступа' }, 403);
      if (fd.get('consent') !== 'true') return answer(env, { error: 'Подтвердите права на видео' }, 400);
      const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
      const now = Date.now();
      const hits = (attempts.get(ip) || []).filter(t => now - t < 3600000);
      if (hits.length >= 12) return answer(env, { error: 'Лимит: 12 запросов обработки в час (на экземпляр Worker)' }, 429);
      attempts.set(ip, [...hits, now]);
      const action = fd.get('action');
      if (action === 'upload') {
        const f = fd.get('video');
        if (!(f instanceof File) || f.size === 0 || f.size > 30 * 1024 * 1024) throw new Error('Для загрузки до 100 МБ обновите страницу');
        const b = new Uint8Array(await f.slice(0, 16).arrayBuffer());
        const mp4 = b[4] === 102 && b[5] === 116 && b[6] === 121 && b[7] === 112;
        const webm = b[0] === 26 && b[1] === 69 && b[2] === 223 && b[3] === 163;
        if (!mp4 && !webm) throw new Error('Нужен MP4, MOV или WEBM');
        const ext = webm ? 'webm' : b[8] === 113 && b[9] === 116 ? 'mov' : 'mp4';
        const d = await request(env, `/media/upload/binary?ext=${ext}`, { method: 'POST', headers: { 'Content-Type': ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4', file: `source.${ext}` }, body: f });
        if (!d.download_url) throw new Error('Сервис не вернул адрес файла');
        return answer(env, { video: d.download_url });
      }
      let model = ''; let input: Record<string, unknown> = {};
      if (action === 'edit') {
        const duration = Number(fd.get('duration'));
        if (![30, 45, 60].includes(duration)) throw new Error('Выберите 30, 45 или 60 секунд');
        const variant = Number(fd.get('variant'));
        if (![1, 2, 3].includes(variant)) throw new Error('Неверный вариант');
        const focus = ['a compelling opening and useful takeaway', 'a surprising or emotional moment', 'a practical explanation or memorable conclusion'][variant - 1];
        model = 'wavespeed-ai/ai-video-editor/auto-clip';
        input = { videos: [source(fd.get('video'))], aspect_ratio: '9:16', caption_style: 'none', language: 'auto', prompt: `Create a self-contained highlight approximately ${duration} seconds long. Focus on ${focus}. Preserve original speech. Additional editorial instructions: ${String(fd.get('prompt') || '').slice(0, 2000)}` };
      } else if (action === 'caption') {
        const id = String(fd.get('job') || '');
        if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('Неверный ID задачи');
        const d = await request(env, `/predictions/${id}/result`);
        if (d.status !== 'completed' || !Array.isArray(d.outputs) || typeof d.outputs[0] !== 'string' || !d.outputs[0].startsWith('https://')) throw new Error('Клип ещё не готов');
        model = 'wavespeed-ai/ai-video-editor/video-captioner';
        input = { video: d.outputs[0], language: 'auto', translate_to: fd.get('russian_source') === 'true' ? 'none' : 'ru', template: 'bold-pop', emoji: false, highlight_keywords: true, remove_silence: false, remove_filler_words: false, aspect_ratio: '9:16' };
      } else throw new Error('Неизвестная операция');
      const d = await request(env, '/' + model, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) });
      if (!d.id) throw new Error('Нет ID задачи');
      return answer(env, { job_id: d.id });
    } catch (e) { return answer(env, { error: e instanceof Error ? e.message : 'Ошибка обработки' }, 400); }
  }
};
