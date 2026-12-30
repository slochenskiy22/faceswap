'use client';
import Link from 'next/link';
import { useT } from '@/lib/i18n';

export default function Home() {
  const { t } = useT();
  return (
    <section className='py-16 text-center'>
      <h1 className='text-4xl font-extrabold sm:text-5xl'>{t('title')}</h1>
      <p className='mx-auto mt-4 max-w-xl text-slate-600 dark:text-slate-400'>{t('desc')}</p>
      <Link href='/editor' className='mt-8 inline-block rounded-xl bg-indigo-600 px-8 py-3 font-semibold text-white hover:bg-indigo-500'>{t('try')}</Link>
    </section>
  );
}
