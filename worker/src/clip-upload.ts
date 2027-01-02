import type { Env } from './index';
const MAX_BYTES = 100_000_000;
const hits = new Map<string, number[]>();
export async function uploadClip(req: Request, env: Env): Promise<Response> {
  const headers = {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
    'Access-Control-Allow-Methods': 'POST,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type,X-Access-Code,X-Consent',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'Content-Type': 'application/json',
  };
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers });
  if (req.headers.get('Origin') && req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return reply({ error: 'Forbidden' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return reply({ error: 'method_not_allowed' }, 405);
  try {
    if (env.ACCESS_CODE && decodeURIComponent(req.headers.get('X-Access-Code') || '') !== env.ACCESS_CODE) return reply({ error: 'Неверный код доступа' }, 403);
    if (req.headers.get('X-Consent') !== 'true') return reply({ error: 'Подтвердите права на видео' }, 400);
    const declared = req.headers.get('Content-Length');
    const size = declared === null ? null : Number(declared);
    if (size !== null && (!Number.isSafeInteger(size) || size < 16 || size > MAX_BYTES)) return reply({ error: 'Нужно видео до 100 МБ (100 000 000 байт)' }, 413);
    if (!req.body) return reply({ error: 'Пустой файл' }, 400);
    const ip = req.headers.get('CF-Connecting-IP') || 'unknown';
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
    if (recent.length >= 12) return reply({ error: 'Лимит: 12 загрузок в час (на экземпляр Worker)' }, 429);
    if (hits.size > 10000) hits.clear();
    hits.set(ip, [...recent, now]);
    const reader = req.body.getReader();
    const prefix: Uint8Array[] = [];
    const magic = new Uint8Array(16);
    let total = 0;
    let filled = 0;
    while (filled < 16) {
      const part = await reader.read();
      if (part.done) { await reader.cancel(); return reply({ error: 'Пустое или повреждённое видео' }, 400); }
      total += part.value.byteLength;
      if (total > MAX_BYTES) { await reader.cancel(); return reply({ error: 'Файл больше 100 МБ' }, 413); }
      const take = Math.min(16 - filled, part.value.byteLength);
      magic.set(part.value.subarray(0, take), filled); filled += take;
      prefix.push(part.value);
    }
    const mp4 = magic[4] === 102 && magic[5] === 116 && magic[6] === 121 && magic[7] === 112;
    const webm = magic[0] === 26 && magic[1] === 69 && magic[2] === 223 && magic[3] === 163;
    if (!mp4 && !webm) { await reader.cancel(); return reply({ error: 'Нужен MP4, MOV или WEBM' }, 415); }
    const ext = webm ? 'webm' : magic[8] === 113 && magic[9] === 116 ? 'mov' : 'mp4';
    const mime = ext === 'webm' ? 'video/webm' : ext === 'mov' ? 'video/quicktime' : 'video/mp4';
    let overflow = false;
    const body = new ReadableStream<Uint8Array>({
      async pull(controller) {
        const first = prefix.shift();
        if (first) { controller.enqueue(first); return; }
        try {
          const part = await reader.read();
          if (part.done) {
            if (size !== null && total !== size) { controller.error(new Error('Размер файла не совпадает')); return; }
            controller.close(); return;
          }
          total += part.value.byteLength;
          if (total > MAX_BYTES) { overflow = true; await reader.cancel(); controller.error(new Error('Файл больше 100 МБ')); return; }
          controller.enqueue(part.value);
        } catch (e) { controller.error(e); }
      },
      cancel(reason) { return reader.cancel(reason); },
    });
    let response: Response;
    try {
      response = await fetch(`https://api.wavespeed.ai/api/v3/media/upload/binary?ext=${ext}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.WAVESPEED_API_KEY}`, 'Content-Type': mime, file: `source.${ext}` },
        body,
      });
    } catch {
      await reader.cancel().catch(() => undefined);
      return reply({ error: overflow ? 'Файл больше 100 МБ' : 'Передача видео не удалась. Проверьте соединение и настройки Worker.' }, overflow ? 413 : 502);
    }
    await reader.cancel().catch(() => undefined);
    const result: any = await response.json().catch(() => ({}));
    if (!response.ok) return reply({ error: `WaveSpeed отклонил загрузку (${response.status}).` }, 502);
    const video = (result.data ?? result).download_url;
    if (typeof video !== 'string' || !video.startsWith('https://')) return reply({ error: 'Сервис не вернул адрес файла' }, 502);
    return reply({ video });
  } catch { return reply({ error: 'Некорректный запрос загрузки' }, 400); }
}
