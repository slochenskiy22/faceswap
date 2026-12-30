const API = process.env.NEXT_PUBLIC_API_URL || '';
export const MAX = 10 * 1024 * 1024;
export const MAXV = 30 * 1024 * 1024;
export const MAX_SEC = 15;
const OK = ['image/jpeg', 'image/png', 'image/webp'];
const OKV = ['video/mp4', 'video/quicktime', 'video/webm'];

// Client-side validation; the Worker validates again by magic bytes
export function validate(f: File): string | null {
  if (!OK.includes(f.type)) return 'bad_format';
  if (f.size > MAX) return 'file_too_large';
  return null;
}

export function validateVideo(f: File): string | null {
  if (!OKV.includes(f.type)) return 'bad_video';
  if (f.size > MAXV) return 'video_too_large';
  return null;
}

export function videoSeconds(f: File): Promise<number> {
  return new Promise((ok, no) => {
    const v = document.createElement('video');
    const u = URL.createObjectURL(f);
    v.preload = 'metadata';
    v.onloadedmetadata = () => { URL.revokeObjectURL(u); ok(v.duration); };
    v.onerror = () => { URL.revokeObjectURL(u); no(new Error('bad_video')); };
    v.src = u;
  });
}

async function json(r: Response) {
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || 'internal'); }
  return r.json();
}

export async function swap(photo: File, donor: File): Promise<string> {
  const fd = new FormData();
  fd.append('photo', photo); fd.append('donor', donor); fd.append('consent', 'true');
  const r = await fetch(`${API}/api/swap`, { method: 'POST', body: fd }).catch(() => { throw new Error('internal'); });
  return (await json(r)).job_id;
}

export async function swapVideo(video: File, character: File): Promise<string> {
  const fd = new FormData();
  fd.append('video', video); fd.append('character', character); fd.append('consent', 'true');
  const r = await fetch(`${API}/api/video-swap`, { method: 'POST', body: fd }).catch(() => { throw new Error('internal'); });
  return (await json(r)).job_id;
}

export const poll = async (id: string) =>
  json(await fetch(`${API}/api/jobs/${id}`).catch(() => { throw new Error('internal'); }));

export const remove = (id: string) => fetch(`${API}/api/jobs/${id}`, { method: 'DELETE' }).catch(() => {});

export async function fetchVideoResult(id: string): Promise<string> {
  const r = await fetch(`${API}/api/jobs/${id}/result`).catch(() => { throw new Error('internal'); });
  if (!r.ok) throw new Error('internal');
  return URL.createObjectURL(new Blob([await r.blob()], { type: 'video/mp4' }));
}

// Download the result and add a visible 'AI-generated' watermark in the browser
export async function fetchResult(id: string): Promise<string> {
  const r = await fetch(`${API}/api/jobs/${id}/result`);
  if (!r.ok) throw new Error('internal');
  const bmp = await createImageBitmap(await r.blob());
  const c = document.createElement('canvas');
  c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d')!;
  g.drawImage(bmp, 0, 0);
  const fs = Math.max(12, Math.round(bmp.width / 40));
  g.font = `${fs}px sans-serif`; g.fillStyle = 'rgba(255,255,255,0.65)'; g.textAlign = 'right';
  g.fillText('AI-generated', bmp.width - fs / 2, bmp.height - fs / 2);
  return new Promise((ok, no) => c.toBlob((b) => (b ? ok(URL.createObjectURL(b)) : no(new Error('internal'))), 'image/png'));
}
