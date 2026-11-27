import type { Metadata, Viewport } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Cochera cubierta · Hotel Eleton',
  description: 'Gestión de la cochera cubierta del Hotel Eleton',
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
  appleWebApp: { capable: true, title: 'Cochera' },
};

export const viewport: Viewport = { themeColor: '#1f3a5f', width: 'device-width', initialScale: 1 };

// Aplica el modo oscuro guardado antes de pintar, para que no parpadee.
const scriptModo = `try{if(JSON.parse(localStorage.getItem("cc.modo"))==="oscuro")document.documentElement.dataset.modo="oscuro"}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: scriptModo }} />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&display=swap" rel="stylesheet" />
      </head>
      <body>{children}</body>
    </html>
  );
}
