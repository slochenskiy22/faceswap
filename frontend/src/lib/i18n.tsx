'use client';
import { createContext, useContext, useEffect, useState, ReactNode } from 'react';

const dict = {
  ru: {
    title: 'Замена лица на фото', desc: 'Загрузите фото и лицо-донора — получите результат за секунды.', try: 'Попробовать',
    photo: 'Исходное фото', donor: 'Лицо-донор', drop: 'Перетащите файл или нажмите', swap: 'Заменить лицо',
    again: 'Повторить', download: 'Скачать', before: 'До', after: 'После', processing: 'Обработка…',
    consent: 'Я подтверждаю, что имею право использовать эти фото и согласие изображённых людей',
    privacy: 'Конфиденциальность', terms: 'Условия', report: 'Пожаловаться',
    file_too_large: 'Файл больше 10 МБ', bad_format: 'Допустимы JPG, PNG, WEBP', no_face: 'Лицо не найдено',
    timeout: 'Превышено время обработки', nsfw: 'Контент заблокирован', rate_limited: 'Слишком много запросов, подождите',
    internal: 'Ошибка обработки, попробуйте позже', consent_required: 'Нужно согласие', not_found: 'Не найдено',
  },
  en: {
    title: 'Face swap for photos', desc: 'Upload a photo and a donor face — get the result in seconds.', try: 'Try it',
    photo: 'Source photo', donor: 'Donor face', drop: 'Drop a file or click', swap: 'Swap face',
    again: 'Retry', download: 'Download', before: 'Before', after: 'After', processing: 'Processing…',
    consent: 'I confirm I have the right to use these photos and the consent of the people depicted',
    privacy: 'Privacy', terms: 'Terms', report: 'Report content',
    file_too_large: 'File is larger than 10 MB', bad_format: 'Only JPG, PNG, WEBP allowed', no_face: 'No face found',
    timeout: 'Processing timed out', nsfw: 'Content blocked', rate_limited: 'Too many requests, please wait',
    internal: 'Processing error, try again later', consent_required: 'Consent required', not_found: 'Not found',
  },
} as const;
type Lang = keyof typeof dict;

const Ctx = createContext<{ lang: Lang; t: (k: string) => string; setLang: (l: Lang) => void }>(null as any);

export function I18nProvider({ children }: { children: ReactNode }) {
  const [lang, setL] = useState<Lang>('ru');
  useEffect(() => { const s = localStorage.getItem('lang') as Lang; if (s in dict) setL(s); }, []);
  const setLang = (l: Lang) => { setL(l); localStorage.setItem('lang', l); };
  const t = (k: string) => (dict[lang] as Record<string, string>)[k] ?? k;
  return <Ctx.Provider value={{ lang, t, setLang }}>{children}</Ctx.Provider>;
}
export const useT = () => useContext(Ctx);
