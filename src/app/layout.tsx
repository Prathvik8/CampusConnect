import type { Metadata } from 'next';
import './globals.css';
import { Navigation } from '@/components/navigation/Navigation';

export const metadata: Metadata = {
  title: 'CampusConnect — Global Academy of Technology, Bengaluru',
  description: 'Official event operations, student ticketing, and verified gate attendance for Global Academy of Technology, Bengaluru.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased min-h-screen flex flex-col bg-[#F7F6F2] text-[#191B20]" suppressHydrationWarning>
        <Navigation />
        <main className="flex-1">
          {children}
        </main>
        <footer className="border-t border-[#E5E4DF] bg-white py-10 mt-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#686C75]">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-[#191B20]">CampusConnect</span>
              <span>— Global Academy of Technology, Bengaluru</span>
            </div>
            <p>Database-enforced registration limits & verified attendance.</p>
          </div>
        </footer>
      </body>
    </html>
  );
}
