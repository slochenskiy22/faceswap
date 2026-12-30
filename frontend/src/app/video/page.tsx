'use client';
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/Dropzone';
import { useT } from '@/lib/i18n';
import { MAX_SEC, validateVideo, videoSeconds, swapVideo, poll, fetchVideoResult, remove } from '@/lib/api';

export default function VideoEditor() {
  const { t } = useT();
  const [video, setVideo] = useState<File | null>(null);
  const [character, setCharacter] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [vErr, setVErr] = useState('');
  const [res, setRes] = useState<string | null>(null);
  const [preview, setPreview] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!video) { setPreview(''); return; }
    const u = URL.createObjectURL(video); setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [video]);

  const take = async (f?: File) => {
    if (!f) return;
    let e = validateVideo(f);
    if (!e) {
      try { if ((await videoSeconds(f)) > MAX_SEC + 0.5) e = 'video_too_long'; }
      catch { e = 'bad_video'; }
    }
    setVErr(e ? t(e) : '');
    if (!e) setVideo(f);
  };

  const run = async () => {
    if (!video || !character) return;
    setBusy(true); setError(''); setRes(null); setProgress(5);
    let id = '';
    try {
      id = await swapVideo(video, character);
      const t0 = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 3000));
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

  return (
    <div className='space-y-6'>
      <div>
        <h1 className='text-2xl font-bold'>{t('video_title')}</h1>
        <p className='mt-1 text-slate-500'>{t('video_desc')}</p>
        <p className='mt-1 text-sm text-slate-500'>{t('video_hint')}</p>
      </div>
      <div className='grid gap-6 sm:grid-cols-2'>
        <div>
          <p className='mb-2 font-medium'>{t('video')}</p>
          <div onClick={() => input.current?.click()} onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files[0]); }}
            className='flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-indigo-500 dark:border-slate-700'>
            {preview ? <video src={preview} controls muted className='h-full w-full object-contain' /> : <span className='px-4 text-center'>{t('video_drop')}</span>}
            <input ref={input} type='file' hidden accept='video/mp4,video/quicktime,video/webm' onChange={(e) => take(e.target.files?.[0])} />
          </div>
          {vErr && <p className='mt-1 text-sm text-red-500'>{vErr}</p>}
        </div>
        <Dropzone label={t('character')} file={character} onFile={setCharacter} />
      </div>
      <label className='flex gap-2 text-sm'><input type='checkbox' checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('consent')}</label>
      <button disabled={!video || !character || !consent || busy} onClick={run}
        className='w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white disabled:opacity-40 sm:w-auto sm:px-8'>{t('swap_video')}</button>
      {busy && (
        <div>
          <p className='text-sm'>{t('processing')} {progress}%</p>
          <div className='mt-1 h-2 rounded bg-slate-200 dark:bg-slate-800'><div className='h-2 rounded bg-indigo-600 transition-all' style={{ width: `${progress}%` }} /></div>
        </div>
      )}
      {error && <p role='alert' className='rounded bg-red-500/10 p-3 text-red-500'>{t(error)}</p>}
      {res && (
        <div className='space-y-4'>
          <div className='relative'>
            <video src={res} controls className='w-full rounded-2xl' />
            <span className='pointer-events-none absolute bottom-12 right-3 rounded bg-black/40 px-2 py-0.5 text-xs text-white'>{t('ai_label')}</span>
          </div>
          <div className='flex justify-center gap-3'>
            <a href={res} download='faceswap-video-ai-generated.mp4' className='rounded-xl bg-emerald-600 px-6 py-2 font-semibold text-white'>{t('download')}</a>
            <button onClick={() => { setRes(null); setProgress(0); }} className='rounded-xl border px-6 py-2'>{t('again')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
