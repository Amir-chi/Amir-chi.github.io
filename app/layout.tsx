import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL('https://amir-chi.github.io'), // link previews (LinkedIn etc.) need absolute image URLs
  title: 'Amirreza Chami — Portfolio',
  description: 'Computer Engineering student building IoT, computer vision and web products.',
  openGraph: {
    type: 'website', url: '/', siteName: 'AmirChi Island',
    title: "AmirChi Island — Amirreza Chami's 3D portfolio",
    description: "Don't scroll my portfolio. Drive through it: find the project zones on a 3D island, watch the sunset, then land on my résumé.",
  },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
