'use client';
import Link from 'next/link';
import { useEffect, useState, ReactNode } from 'react';
import { I18nProvider, useT } from '@/lib/i18n';
function Inner({ children }: { children: ReactNode }) {
  const { t, lang, setLang } = useT();
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const s = localStorage.getItem('theme');
    const d = s ? s === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
    setDark(d); document.documentElement.classList.toggle('dark', d);
  }, []);
  const toggle = () => { const d = !dark; setDark(d); localStorage.setItem('theme', d ? 'dark' : 'light'); document.documentElement.classList.toggle('dark', d); };
  return <>
    <header className='flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800'>
      <nav className='flex flex-wrap items-center gap-4'>
        <Link href='/' className='font-bold'>FaceSwap</Link>
        <Link href='/editor' className='text-sm hover:text-indigo-600'>{t('tab_photo')}</Link>
        <Link href='/video' className='text-sm hover:text-indigo-600'>{t('tab_video')}</Link>
        <Link href='/cartoons' className='text-sm hover:text-indigo-600'>{lang === 'ru' ? 'Мультики' : 'Cartoons'}</Link>
        <Link href='/clips' className='text-sm hover:text-indigo-600'>{lang === 'ru' ? 'Клипы' : 'Clips'}</Link>
      </nav>
      <div className='flex gap-2 text-sm'>
        <button onClick={() => setLang(lang === 'ru' ? 'en' : 'ru')} className='rounded border px-2 py-1'>{lang === 'ru' ? 'EN' : 'RU'}</button>
        <button onClick={toggle} className='rounded border px-2 py-1' aria-label='theme'>{dark ? 'Светлая' : 'Тёмная'}</button>
      </div>
    </header>
    <main className='mx-auto max-w-3xl px-4 py-8'>{children}</main>
    <footer className='mx-auto flex max-w-3xl gap-4 px-4 py-8 text-sm text-slate-500'><Link href='/privacy'>{t('privacy')}</Link><Link href='/terms'>{t('terms')}</Link><Link href='/report'>{t('report')}</Link></footer>
  </>;
}
export default function Shell({ children }: { children: ReactNode }) { return <I18nProvider><Inner>{children}</Inner></I18nProvider>; }
