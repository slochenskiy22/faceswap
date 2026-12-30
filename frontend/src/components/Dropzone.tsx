'use client';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n';
import { validate } from '@/lib/api';

export default function Dropzone({ label, file, onFile }: { label: string; file: File | null; onFile: (f: File | null) => void }) {
  const { t } = useT();
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!file) { setUrl(''); return; }
    const u = URL.createObjectURL(file); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);
  const take = (f?: File) => {
    if (!f) return;
    const e = validate(f);
    setErr(e ? t(e) : '');
    if (!e) onFile(f);
  };
  return (
    <div>
      <p className='mb-2 font-medium'>{label}</p>
      <div onClick={() => ref.current?.click()} onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => { e.preventDefault(); take(e.dataTransfer.files[0]); }}
        className='flex aspect-square cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 text-sm text-slate-500 hover:border-indigo-500 dark:border-slate-700'>
        {url ? <img src={url} alt='' className='h-full w-full object-contain' /> : <span className='px-4 text-center'>{t('drop')}</span>}
        <input ref={ref} type='file' hidden accept='image/jpeg,image/png,image/webp' onChange={(e) => take(e.target.files?.[0])} />
      </div>
      {err && <p className='mt-1 text-sm text-red-500'>{err}</p>}
    </div>
  );
}
