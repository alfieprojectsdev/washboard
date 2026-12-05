import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import GoatCounterAnalytics from '@/components/GoatCounterAnalytics';
import FeedbackButton from '@/components/FeedbackButton';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const spaceGrotesk = Space_Grotesk({
  subsets: ['latin'],
  weight: ['500', '700'],
  variable: '--font-space-grotesk',
  display: 'swap',
});

export const metadata: Metadata = {
  title: "Washboard",
  description: "Car wash queue management system",
  // iOS "Add to Home Screen" opens the dashboard without Safari's address bar.
  appleWebApp: { capable: true, title: "Washboard", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: '#0b5cc2',
  colorScheme: 'light',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} ${spaceGrotesk.variable}`}>
      <body className="antialiased">
        {children}
        {/* Room to scroll page content clear of the floating Feedback button. */}
        <div aria-hidden="true" className="h-16" />
        <FeedbackButton />
        <GoatCounterAnalytics />
      </body>
    </html>
  );
}
