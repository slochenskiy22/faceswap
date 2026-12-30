import './globals.css';
import Shell from '@/components/Shell';

export const metadata = { title: 'FaceSwap', description: 'AI face swap' };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang='ru' suppressHydrationWarning>
      <body><Shell>{children}</Shell></body>
    </html>
  );
}
