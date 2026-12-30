'use client';
import { useEffect, useRef, useState } from 'react';
import Dropzone from '@/components/Dropzone';
import Compare from '@/components/Compare';
import { useT } from '@/lib/i18n';
import { swap, poll, fetchResult, remove } from '@/lib/api';

export default function Editor() {
  const { t } = useT();
  const [photo, setPhoto] = useState<File | null>(null);
  const [donor, setDonor] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const [res, setRes] = useState<string | null>(null);
  const [before, setBefore] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  useEffect(() => {
    if (!photo) { setBefore(''); return; }
    const u = URL.createObjectURL(photo); setBefore(u);
    return () => URL.revokeObjectURL(u);
  }, [photo]);

  const run = async () => {
    if (!photo || !donor) return;
    setBusy(true); setError(''); setRes(null); setProgress(5);
    let id = '';
    try {
      id = await swap(photo, donor);
      const t0 = Date.now();
      for (;;) {
        await new Promise((r) => setTimeout(r, 1500));
        if (!alive.current) return;
        if (Date.now() - t0 > 180000) throw new Error('timeout');
        const j = await poll(id);
        setProgress(j.progress);
        if (j.status === 'error') throw new Error(j.error || 'internal');
        if (j.status === 'done') { setRes(await fetchResult(id)); break; }
      }
    } catch (e: any) { setError(e.message || 'internal'); }
    if (id) remove(id);
    setBusy(false);
  };

  return (
    <div className='space-y-6'>
      <div className='grid gap-6 sm:grid-cols-2'>
        <Dropzone label={t('photo')} file={photo} onFile={setPhoto} />
        <Dropzone label={t('donor')} file={donor} onFile={setDonor} />
      </div>
      <label className='flex gap-2 text-sm'><input type='checkbox' checked={consent} onChange={(e) => setConsent(e.target.checked)} />{t('consent')}</label>
      <button disabled={!photo || !donor || !consent || busy} onClick={run}
        className='w-full rounded-xl bg-indigo-600 py-3 font-semibold text-white disabled:opacity-40 sm:w-auto sm:px-8'>{t('swap')}</button>
      {busy && (
        <div>
          <p className='text-sm'>{t('processing')} {progress}%</p>
          <div className='mt-1 h-2 rounded bg-slate-200 dark:bg-slate-800'><div className='h-2 rounded bg-indigo-600 transition-all' style={{ width: `${progress}%` }} /></div>
        </div>
      )}
      {error && <p role='alert' className='rounded bg-red-500/10 p-3 text-red-500'>{t(error)}</p>}
      {res && (
        <div className='space-y-4'>
          <Compare before={before} after={res} />
          <div className='flex justify-center gap-3'>
            <a href={res} download='faceswap-ai-generated.png' className='rounded-xl bg-emerald-600 px-6 py-2 font-semibold text-white'>{t('download')}</a>
            <button onClick={() => { setRes(null); setProgress(0); }} className='rounded-xl border px-6 py-2'>{t('again')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
