import type { Metadata, Viewport } from 'next';
import './globals.css';
import { Navigation } from '@/components/navigation/Navigation';
import { DeveloperFooterCredit } from '@/components/DeveloperBadge';

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#F7F6F2',
};

export const metadata: Metadata = {
  title: 'CampusConnect — Global Academy of Technology, Bengaluru',
  description: 'Official event operations, student ticketing, and verified gate attendance for Global Academy of Technology, Bengaluru.',
  authors: [{ name: 'Prathvik Shetty', url: 'https://github.com/Prathvik8' }],
  icons: {
    icon: '/images/gat-logo.png',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased min-h-screen flex flex-col bg-[#F7F6F2] text-[#191B20] overflow-x-hidden" suppressHydrationWarning>
        <Navigation />
        <main className="flex-1 w-full">
          {children}
        </main>
        <footer className="border-t border-[#E5E4DF] bg-white py-8 sm:py-10 mt-12 sm:mt-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-5 text-xs text-[#686C75]">
            <div className="flex items-center gap-3">
              <img
                src="/images/gat-logo.png"
                alt="Global Academy of Technology Logo"
                className="h-9 w-auto rounded-[4px] bg-white p-0.5 border border-[#E5E4DF] object-contain shrink-0"
              />
              <div className="space-y-0.5">
                <div>
                  <span className="font-semibold text-[#191B20]">CampusConnect</span>
                  <span> — Global Academy of Technology, Bengaluru</span>
                </div>
                <p className="text-[11px] text-[#686C75]">
                  Database-enforced registration limits &amp; verified attendance.
                </p>
              </div>
            </div>
            <DeveloperFooterCredit />
          </div>
        </footer>
      </body>
    </html>
  );
}
