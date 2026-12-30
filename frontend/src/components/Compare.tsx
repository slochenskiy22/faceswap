'use client';
import { useState } from 'react';
import { useT } from '@/lib/i18n';

export default function Compare({ before, after }: { before: string; after: string }) {
  const { t } = useT();
  const [p, setP] = useState(50);
  return (
    <div className='relative mx-auto max-w-xl select-none overflow-hidden rounded-2xl'>
      <img src={after} alt={t('after')} className='block w-full' />
      <div className='absolute inset-0' style={{ clipPath: `inset(0 ${100 - p}% 0 0)` }}>
        <img src={before} alt={t('before')} className='h-full w-full object-cover' />
      </div>
      <div className='absolute inset-y-0 w-0.5 bg-white' style={{ left: `${p}%` }} />
      <input type='range' min={0} max={100} value={p} onChange={(e) => setP(+e.target.value)}
        className='absolute inset-0 h-full w-full cursor-ew-resize opacity-0' aria-label='compare' />
      <span className='absolute left-2 top-2 rounded bg-black/60 px-2 text-xs text-white'>{t('before')}</span>
      <span className='absolute right-2 top-2 rounded bg-black/60 px-2 text-xs text-white'>{t('after')}</span>
    </div>
  );
}
