import type { Metadata } from 'next';
import { Noto_Sans_JP } from 'next/font/google';
import './globals.css';
import { AppProvider } from '@/lib/appStore';
import { AuthGate } from '@/components/AuthGate';
import { Navbar } from '@/components/Navbar';

const notoSansJp = Noto_Sans_JP({
  subsets: ['latin'],
  weight: ['500', '700', '900'],
  variable: '--font-noto-sans-jp',
});

export const metadata: Metadata = {
  title: '単位防衛スライド・レイド（SlideRaid）',
  description:
    '講義スライドPDFから即座に3Dレイドボス＆4択・〇×クイズを生成し、みんなで単位を防衛する協力学習ゲーム',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className={notoSansJp.variable}>
      <body className="min-h-screen antialiased selection:bg-amber-300 selection:text-slate-900">
        <AppProvider>
          <AuthGate>
            <Navbar />
            <main className="min-h-[calc(100vh-58px)]">{children}</main>
          </AuthGate>
        </AppProvider>
      </body>
    </html>
  );
}
