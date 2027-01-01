'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { poll, fetchVideoResult, remove } from '@/lib/api';

const API = process.env.NEXT_PUBLIC_API_URL || '';
const MAXREF = 10;
const MAXP = 5000;
const RMAX = 25 * 1024 * 1024;
const RTOTAL = 60 * 1024 * 1024;
const OKT = ['image/jpeg', 'image/png', 'image/webp'];
const PRICE: Record<string, number> = { '480p': 0.072, '720p': 0.144, '1080p': 0.288 };

const L = {
  ru: {
    title: 'Мультики по описанию', desc: 'Опишите сцену, и нейросеть Seedance 2.6 Flash создаст короткий мультфильм со звуком.',
    hint: 'Ролик от 4 до 30 секунд. Генерация занимает несколько минут.',
    prompt: 'Описание сцены', ph: 'Например: маленький рыжий лисёнок запускает воздушного змея на зелёном холме, камера плавно облетает его',
    dlg: 'Реплика персонажа (необязательно)', dlg_ph: 'Точный текст, который персонаж скажет вслух',
    dlg_hint: 'Пишите кириллицей, одна реплика одного персонажа, короткими фразами: примерно 12–18 слов на 6–8 секунд. Для русской речи официальной гарантии у модели нет, поэтому произношение нужно проверять.',
    lang: 'Язык речи', l_ru: 'Русский', l_en: 'Английский',
    refs: 'Референсы', refs_hint: 'До 10 картинок (JPG, PNG, WEBP, до 25 МБ каждая, всего до 60 МБ): герои, предметы, стиль. В описании можно ссылаться на них как @Image 1, @Image 2 и так далее.',
    refs_add: 'Добавить картинки',
    style: 'Стиль', s3d: '3D-мультфильм', s2d: 'Классический 2D', anime: 'Аниме', clay: 'Пластилин',
    ratio: 'Формат', quality: 'Качество', q480: '480p — экономно', q720: '720p — стандарт', q1080: '1080p — максимум',
    dur: 'Длительность', sec: 'с', cost: 'Примерная стоимость', audio: 'Со звуком', code: 'Код доступа (если требуется)',
    ok: 'Я подтверждаю, что описание и референсы не нарушают права третьих лиц и не содержат реальных людей без их согласия',
    go: 'Создать мультик', bad_prompt: 'Описание должно быть от 5 до 5000 символов', access_denied: 'Неверный код доступа', ai: 'Создано ИИ',
    too_many_refs: 'Можно загрузить не более 10 референсов', file_too_large: 'Файл больше 25 МБ', total_too_large: 'Общий размер референсов больше 60 МБ',
    too_expensive: 'Слишком дорогой запрос: уменьшите длительность или выберите качество пониже',
  },
  en: {
    title: 'Cartoons from a text prompt', desc: 'Describe a scene and Seedance 2.6 Flash will create a short cartoon with sound.',
    hint: 'From 4 to 30 seconds. Generation takes a few minutes.',
    prompt: 'Scene description', ph: 'For example: a little red fox flies a kite on a green hill, the camera slowly circles around it',
    dlg: 'Character line (optional)', dlg_ph: 'The exact words the character will say out loud',
    dlg_hint: 'Use one short line from one speaker: about 12–18 words per 6–8 seconds. Always check the pronunciation.',
    lang: 'Speech language', l_ru: 'Russian', l_en: 'English',
    refs: 'References', refs_hint: 'Up to 10 images (JPG, PNG, WEBP, up to 25 MB each, 60 MB total): characters, objects, style. You can mention them in the prompt as @Image 1, @Image 2 and so on.',
    refs_add: 'Add images',
    style: 'Style', s3d: '3D animated', s2d: 'Classic 2D', anime: 'Anime', clay: 'Claymation',
    ratio: 'Aspect ratio', quality: 'Quality', q480: '480p — economy', q720: '720p — standard', q1080: '1080p — maximum',
    dur: 'Duration', sec: 's', cost: 'Estimated cost', audio: 'With sound', code: 'Access code (if required)',
    ok: 'I confirm the description and references do not infringe third-party rights and do not depict real people without their consent',
    go: 'Create cartoon', bad_prompt: 'Description must be 5 to 5000 characters', access_denied: 'Wrong access code', ai: 'AI-generated',
    too_many_refs: 'No more than 10 references', file_too_large: 'File is larger than 25 MB', total_too_large: 'References are larger than 60 MB in total',
    too_expensive: 'Request is too expensive: shorten the video or choose lower quality',
  },
} as const;

export default function Cartoons() {
  const { t, lang } = useT();
  const x = L[lang as 'ru' | 'en'] || L.ru;
  const msg = (e: string) => (x as Record<string, string>)[e] ?? t(e);
  const [prompt, setPrompt] = useState('');
  const [dialogue, setDialogue] = useState('');
  const [speechLang, setSpeechLang] = useState('ru');
  const [style, setStyle] = useState('cartoon3d');
  const [ratio, setRatio] = useState('16:9');
  const [quality, setQuality] = useState('480p');
  const [duration, setDuration] = useState(5);
  const [audio, setAudio] = useState(true);
  const [code, setCode] = useState('');
  const [consent, setConsent] = useState(false);
  const [refs, setRefs] = useState<File[]>([]);
  const [rErr, setRErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [res, setRes] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const urls = useMemo(() => refs.map((f) => URL.createObjectURL(f)), [refs]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);
  const estimate = (PRICE[quality] * duration).toFixed(2);

  const addRefs = (list: FileList | null) => {
    if (!list) return;
    let err = '';
    const next = [...refs];
    let total = next.reduce((s, f) => s + f.size, 0);
    for (const f of Array.from(list)) {
      if (next.length >= MAXREF) { err = msg('too_many_refs'); break; }
      if (!OKT.includes(f.type)) { err = t('bad_format'); continue; }
      if (f.size > RMAX) { err = msg('file_too_large'); continue; }
      if (total + f.size > RTOTAL) { err = msg('total_too_large'); continue; }
      next.push(f); total += f.size;
    }
    setRefs(next); setRErr(err);
    if (input.current) input.current.value = '';
  };

  const run = async () => {
    setBusy(true); setError(''); setRes(null); setProgress(5);
    let id = '';
    try {
      const fd = new FormData();
      fd.append('prompt', prompt); fd.append('style', style); fd.append('aspect_ratio', ratio);
      fd.append('resolution', quality); fd.append('dialogue', dialogue); fd.append('speech_lang', speechLang);
      fd.append('duration', String(duration)); fd.append('audio', String(audio));
      fd.append('code', code); fd.append('consent', 'true');
      refs.forEach((f) => fd.append('refs', f));
      const r = await fetch(`${API}/api/cartoon`, { method: 'POST', body: fd }).catch(() => { throw new Error('internal'); });
      if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'internal'); }
      id = (await r.json()).job_id;
      const t0 = Date.now();
      for (;;) {
        await new Promise((ok) => setTimeout(ok, 4000));
        if (!alive.current) return;
        if (Date.now() - t0 > 1500000) throw new Error('timeout');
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
        <p className='mb-2 font-medium'>{x.prompt} <span className='text-sm font-normal text-slate-500'>{prompt.length}/{MAXP}</span></p>
        <textarea value={prompt} onChange={(e) => setPrompt(e.target.value)} maxLength={MAXP} rows={8} placeholder={x.ph} className={sel} />
      </div>
      <div>
        <p className='mb-1 font-medium'>{x.dlg}</p>
        <p className='mb-2 text-sm text-slate-500'>{x.dlg_hint}</p>
        <textarea value={dialogue} onChange={(e) => setDialogue(e.target.value)} maxLength={600} rows={2} placeholder={x.dlg_ph} className={sel} />
        <label className='mt-2 block text-sm sm:w-64'>{x.lang}
          <select value={speechLang} onChange={(e) => setSpeechLang(e.target.value)} className={sel + ' mt-1'}>
            <option value='ru'>{x.l_ru}</option><option value='en'>{x.l_en}</option>
          </select>
        </label>
      </div>
      <div>
        <p className='mb-1 font-medium'>{x.refs} <span className='text-sm font-normal text-slate-500'>{refs.length}/{MAXREF}</span></p>
        <p className='mb-2 text-sm text-slate-500'>{x.refs_hint}</p>
        <div className='grid grid-cols-3 gap-3 sm:grid-cols-5'>
          {urls.map((u, i) => (
            <div key={u} className='relative aspect-square overflow-hidden rounded-xl border border-slate-300 dark:border-slate-700'>
              <img src={u} alt='' className='h-full w-full object-cover' />
              <span className='absolute left-1 top-1 rounded bg-black/50 px-1.5 text-xs text-white'>{i + 1}</span>
              <button type='button' aria-label='remove' onClick={() => setRefs(refs.filter((_, k) => k !== i))}
                className='absolute right-1 top-1 rounded-full bg-black/60 px-1.5 text-xs text-white'>✕</button>
            </div>
          ))}
          {refs.length < MAXREF && (
            <button type='button' onClick={() => input.current?.click()}
              className='flex aspect-square items-center justify-center rounded-xl border-2 border-dashed border-slate-300 px-2 text-center text-sm text-slate-500 hover:border-indigo-500 dark:border-slate-700'>+ {x.refs_add}</button>
          )}
        </div>
        <input ref={input} type='file' hidden multiple accept='image/jpeg,image/png,image/webp' onChange={(e) => addRefs(e.target.files)} />
        {rErr && <p className='mt-1 text-sm text-red-500'>{rErr}</p>}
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
        <label className='text-sm'>{x.quality}
          <select value={quality} onChange={(e) => setQuality(e.target.value)} className={sel + ' mt-1'}>
            <option value='480p'>{x.q480}</option><option value='720p'>{x.q720}</option><option value='1080p'>{x.q1080}</option>
          </select>
        </label>
      </div>
      <label className='block text-sm'>{x.dur}: {duration} {x.sec}
        <input type='range' min={4} max={30} value={duration} onChange={(e) => setDuration(Number(e.target.value))} className='mt-2 w-full' />
      </label>
      <p className='rounded-lg bg-slate-100 px-3 py-2 text-sm dark:bg-slate-800'>{x.cost}: ≈ ${estimate}</p>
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
