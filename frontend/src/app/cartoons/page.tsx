'use client';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { poll, fetchVideoResult, remove } from '@/lib/api';

const API = process.env.NEXT_PUBLIC_API_URL || '';

const L = {
  ru: {
    title: 'Мультики по описанию', desc: 'Опишите сцену, и нейросеть Seedance 2.5 создаст короткий мультфильм со звуком.',
    hint: 'Ролик до 8 секунд, 480p. Генерация занимает несколько минут.',
    prompt: 'Описание сцены', ph: 'Например: маленький рыжий лисёнок запускает воздушного змея на зелёном холме, камера плавно облетает его',
    style: 'Стиль', s3d: '3D-мультфильм', s2d: 'Классический 2D', anime: 'Аниме', clay: 'Пластилин',
    ratio: 'Формат', dur: 'Длительность', sec: 'с', audio: 'Со звуком', code: 'Код доступа (если требуется)',
    ok: 'Я подтверждаю, что описание не нарушает права третьих лиц и не содержит реальных людей без их согласия',
    go: 'Создать мультик', bad_prompt: 'Описание должно быть от 5 до 1500 символов', access_denied: 'Неверный код доступа', ai: 'Создано ИИ',
  },
  en: {
    title: 'Cartoons from a text prompt', desc: 'Describe a scene and Seedance 2.5 will create a short cartoon with sound.',
    hint: 'Up to 8 seconds, 480p. Generation takes a few minutes.',
    prompt: 'Scene description', ph: 'For example: a little red fox flies a kite on a green hill, the camera slowly circles around it',
    style: 'Style', s3d: '3D animated', s2d: 'Classic 2D', anime: 'Anime', clay: 'Claymation',
    ratio: 'Aspect ratio', dur: 'Duration', sec: 's', audio: 'With sound', code: 'Access code (if required)',
    ok: 'I confirm the description does not infringe third-party rights and does not depict real people without their consent',
    go: 'Create cartoon', bad_prompt: 'Description must be 5 to 1500 characters', access_denied: 'Wrong access code', ai: 'AI-generated',
  },
} as const;

export default function Cartoons() {
  const { t, lang } = useT();
  const x = L[lang as 'ru' | 'en'] || L.ru;
  const msg = (e: string) => (x as Record<string, string>)[e] ?? t(e);
  const [prompt, setPrompt] = useState('');
  const [style, setStyle] = useState('cartoon3d');
  const [ratio, setRatio] = useState('16:9');
  const [duration, setDuration] = useState(5);
  const [audio, setAudio] = useState(true);
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [res, setRes] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const run = async () => {
    setBusy(true); setError(''); setRes(null); setProgress(5);
    let id = '';
    try {
      const r = await fetch(`${API}/api/cartoon`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, style, aspect_ratio: ratio, duration, audio, code, consent: true }),
      }).catch(() => { throw new Error('internal'); });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'internal'); }
      id = (await r.json()).job_id;
      const t0 = Date.now();
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 4000));
        if (!alive.current) return;
        if (Date.now() - t0 > 900000) throw new Error('timeout');
        const j = await poll(id);
        setProgress(j.progress);
        if (j.status === 'error') throw new Error(j.error || 'internal');
        if (j.status === 'done') { setRes(await fetchVideoResult(id)); break; }
      }
    } catch (e: any) { setError(e.message || 'internal'); }
    if (id) remove(id);
    setBusy(false);
  };

  const sel = 'w-full rounded-lg border border-slate-300 bg-transparent px-3 py-2 dark:border-slate-700';
  return (
    <div className='space-y-6'>
      <div>
        <h1 className='text-2xl font-bold'>{x.title}</h1>
        <p className='mt-1 text-slate-500'>{x.desc}</p>
        <p className='mt-1 text-sm text-slate-500'>{x.hint}</p>
      </div>
      <div>
        <p className='mb-2 font-medium'>{x.prompt}</p>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={1500} rows={5} placeholder={x.ph} className={sel} />
      </div>
      <div className='grid gap-4 sm:grid-cols-3'>
        <label className='text-sm'>{x.style}
          <select value={style} onChange={(e) => setStyle(e.target.value)} className={sel + ' mt-1'}>
            <option value='cartoon3d'>{x.s3d}</option><option value='classic2d'>{x.s2d}</option>
            <option value='anime'>{x.anime}</option><option value='clay'>{x.clay}</option>
          </select>
        </label>
        <label className='text-sm'>{x.ratio}
          <select value={ratio} onChange={(e) => setRatio(e.target.value)} className={sel + ' mt-1'}>
            <option value='16:9'>16:9</option><option value='9:16'>9:16</option><option value='1:1'>1:1</option>
          </select>
        </label>
        <label className='text-sm'>{x.dur}: {duration} {x.sec}
          <input type='range' min={4} max={8} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className='mt-3 w-full' />
        </label>
      </div>
      <label className='flex gap-2 text-sm'><input type='checkbox' checked={audio} onChange={(e) => setAudio(e.target.checked)} />{x.audio}</label>
      <label className='block text-sm'>{x.code}
        <input type='password' value={code} onChange={(e) => setCode(e.target.value)} className={sel + ' mt-1 sm:w-64'} />
      </label>
      <label className='flex gap-2 text-sm'><input type='checkbox' checked={consent} onChange={(e) => setConsent(e.target.checked)} />{x.ok}</label>
      <button disabled={prompt.trim().length < 5 || !consent || busy} onClick={run}
        className='w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white disabled:opacity-40 sm:w-auto sm:px-8'>{x.go}</button>
      {busy && (
        <div>
          <p className='text-sm'>{t('processing')} {progress}%</p>
          <div className='mt-1 h-2 rounded bg-slate-200 dark:bg-slate-800'><div className='h-2 rounded bg-indigo-600 transition-all' style={{ width: `${progress}%` }} /></div>
        </div>
      )}
      {error && <p role='alert' className='rounded bg-red-500/10 p-3 text-red-500'>{msg(error)}</p>}
      {res && (
        <div className='space-y-4'>
          <div className='relative'>
            <video src={res} controls autoPlay loop className='w-full rounded-2xl' />
            <span className='pointer-events-none absolute right-3 top-3 rounded bg-black/40 px-2 py-0.5 text-xs text-white'>{x.ai}</span>
          </div>
          <div className='flex justify-center gap-3'>
            <a href={res} download='cartoon-ai-generated.mp4' className='rounded-xl bg-emerald-600 px-6 py-2 font-semibold text-white'>{t('download')}</a>
            <button onClick={() => { setRes(null); setProgress(0); }} className='rounded-xl border px-6 py-2'>{t('again')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
