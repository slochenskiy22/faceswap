'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
const API = process.env.NEXT_PUBLIC_API_URL || '';
const MAX_VIDEO_BYTES = 100_000_000;
type Clip = { url: string; name: string };
export default function Clips() {
  const [url, setUrl] = useState(''); const [file, setFile] = useState<File | null>(null);
  const [count, setCount] = useState(1); const [duration, setDuration] = useState(30);
  const [prompt, setPrompt] = useState(''); const [code, setCode] = useState('');
  const [russian, setRussian] = useState(false); const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false); const [status, setStatus] = useState(''); const [error, setError] = useState('');
  const [clips, setClips] = useState<Clip[]>([]); const blobs = useRef<string[]>([]);
  useEffect(() => () => blobs.current.forEach(u => URL.revokeObjectURL(u)), []);
  async function post(action: string, fields: Record<string, string | Blob>) {
    const fd = new FormData(); fd.set('action', action); fd.set('code', code); fd.set('consent', String(consent));
    Object.entries(fields).forEach(([k, v]) => fd.set(k, v));
    const r = await fetch(API + '/api/clips', { method: 'POST', body: fd });
    const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Ошибка ${r.status}`); return j;
  }
  async function uploadVideo(video: File): Promise<string> {
    const r = await fetch(API + '/api/clips/upload', {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream', 'X-Access-Code': encodeURIComponent(code), 'X-Consent': String(consent) },
      body: video,
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || (r.status === 413 ? 'Файл превышает лимит сервера' : `Ошибка загрузки ${r.status}`));
    if (typeof j.video !== 'string') throw new Error('Сервер не вернул адрес видео');
    return j.video;
  }
  async function wait(id: string) {
    const start = Date.now();
    while (Date.now() - start < 45 * 60 * 1000) {
      await new Promise(r => setTimeout(r, 6000));
      const r = await fetch(`${API}/api/jobs/${encodeURIComponent(id)}`);
      if (!r.ok) throw new Error(`Не удалось проверить задачу: ${r.status}`);
      const j = await r.json(); if (j.status === 'done') return;
      if (j.status === 'error') throw new Error(j.error || 'Обработка не удалась');
    }
    throw new Error('Истекло время ожидания. Задача может продолжать выполняться; не запускайте повторно без проверки WaveSpeed.');
  }
  async function run() {
    setBusy(true); setError(''); setClips([]);
    blobs.current.forEach(u => URL.revokeObjectURL(u)); blobs.current = [];
    try {
      if (!consent) throw new Error('Подтвердите права на видео');
      let source = url.trim();
      if (file) {
        if (!file.size || file.size > MAX_VIDEO_BYTES) throw new Error('Выберите непустое видео до 100 МБ (100 000 000 байт)');
        setStatus('Загружаем исходник… Не закрывайте страницу.'); source = await uploadVideo(file);
      }
      if (!source) throw new Error('Добавьте видео');
      for (let i = 1; i <= count; i++) {
        setStatus(`Клип ${i}/${count}: поиск моментов и монтаж…`);
        const edit = await post('edit', { video: source, duration: String(duration), variant: String(i), prompt });
        await wait(edit.job_id);
        setStatus(`Клип ${i}/${count}: русские субтитры…`);
        const sub = await post('caption', { job: edit.job_id, russian_source: String(russian) });
        await wait(sub.job_id);
        setStatus(`Клип ${i}/${count}: получаем видео…`);
        const r = await fetch(`${API}/api/jobs/${encodeURIComponent(sub.job_id)}/result`);
        if (!r.ok) throw new Error('Не удалось скачать результат');
        const u = URL.createObjectURL(await r.blob()); blobs.current.push(u);
        setClips(prev => [...prev, { url: u, name: `clip-${i}.mp4` }]);
      }
      setStatus('Готово. Проверьте субтитры перед публикацией.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Ошибка'); } finally { setBusy(false); }
  }
  async function share(c: Clip) {
    try {
      const f = new File([await (await fetch(c.url)).blob()], c.name, { type: 'video/mp4' });
      if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f], title: 'Клип' });
      else setError('Передача видео здесь не поддерживается. Скачайте клип и загрузите его в Instagram вручную.');
    } catch (e) { if (!(e instanceof DOMException && e.name === 'AbortError')) setError('Не удалось поделиться. Используйте кнопку «Скачать».'); }
  }
  const field = 'w-full rounded-lg border p-3 bg-transparent';
  return <div className='space-y-5'>
    <h1 className='text-2xl font-bold'>Клипы для Reels</h1>
    <p>Auto Clip выбирает моменты, Video Captioner добавляет русские субтитры. Оригинальная речь сохраняется.</p>
    <p className='text-sm text-slate-500'>Файл до 100 МБ (100 000 000 байт) или прямая HTTPS-ссылка на MP4/MOV/WEBM. Ссылки на страницы YouTube и Instagram пока не импортируются. Длительность приблизительная; разные варианты могут пересекаться.</p>
    <label className='block'>Ссылка на видео<input className={field} value={url} onChange={e => setUrl(e.target.value)} placeholder='https://example.com/video.mp4' disabled={busy || !!file} /></label>
    <label className='block'>Или файл до 100 МБ<input className={field} type='file' accept='video/mp4,video/quicktime,video/webm' disabled={busy} onChange={e => {
      const selected = e.target.files?.[0] || null;
      if (selected && (!selected.size || selected.size > MAX_VIDEO_BYTES)) {
        setFile(null); e.target.value = ''; setError('Выберите непустое видео до 100 МБ (100 000 000 байт)');
      } else { setFile(selected); setError(''); }
    }} /></label>
    <div className='grid gap-3 sm:grid-cols-2'>
      <label>Количество<select className={field} disabled={busy} value={count} onChange={e => setCount(Number(e.target.value))}>{[1,2,3].map(n => <option key={n}>{n}</option>)}</select></label>
      <label>Длительность, секунд<select className={field} disabled={busy} value={duration} onChange={e => setDuration(Number(e.target.value))}>{[30,45,60].map(n => <option key={n}>{n}</option>)}</select></label>
    </div>
    <label className='block'>Что искать в видео?<textarea className={field} disabled={busy} maxLength={2000} value={prompt} onChange={e => setPrompt(e.target.value)} placeholder='Полезные советы, смешные моменты…' /></label>
    <label className='flex gap-2'><input type='checkbox' checked={russian} disabled={busy} onChange={e => setRussian(e.target.checked)} />Исходное видео на русском (без перевода)</label>
    <p className='text-sm'>Если галочка выключена — запрашиваем перевод субтитров на русский. Формат результата 9:16. Монтаж и субтитры оплачиваются отдельно; каждый вариант повторно обрабатывает исходник. Длинные источники дороже. Не гарантируется точность перевода и строгое соблюдение длительности.</p>
    <label className='block'>Код доступа, если задан<input className={field} type='password' value={code} disabled={busy} onChange={e => setCode(e.target.value)} /></label>
    <label className='flex gap-2'><input type='checkbox' checked={consent} disabled={busy} onChange={e => setConsent(e.target.checked)} />У меня есть права на обработку и публикацию этого видео; я согласен с платной обработкой через WaveSpeed.</label>
    <button className='rounded-xl bg-indigo-600 px-6 py-3 text-white disabled:opacity-40' disabled={busy || !consent || (!file && !url.trim())} onClick={run}>{busy ? 'Обработка…' : 'Создать клипы'}</button>
    <p role='status'>{status}</p>{error && <p role='alert' className='text-red-500'>{error}</p>}
    {clips.map(c => <div key={c.url} className='space-y-3 rounded-xl border p-4'><video src={c.url} controls playsInline className='max-h-[600px] w-full rounded-lg' /><div className='flex gap-4'><button onClick={() => share(c)} className='rounded bg-indigo-600 px-4 py-2 text-white'>Поделиться</button><a href={c.url} download={c.name} className='rounded border px-4 py-2'>Скачать</a></div></div>)}
    <Link href='/cartoons' className='block underline'>К генерации мультиков</Link>
  </div>;
}
