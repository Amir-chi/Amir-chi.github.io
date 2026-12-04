import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Amirreza Chami — Portfolio',
  description: 'Computer Engineering student building IoT, computer vision and web products.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
