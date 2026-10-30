import type { Metadata, Viewport } from 'next'
import './globals.css'
import { SITE_URL, SHARE_IMAGE } from '@/lib/site-url'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'ZiMINDEX — the intelligence layer for everyday life in Zimbabwe',
    template: '%s · ZiMINDEX',
  },
  description: 'ZiMINDEX brings together the signals that shape how people live, spend and plan — turning fragmented information into a clearer understanding of the country and the realities of its households.',
  openGraph: {
    type: 'website',
    locale: 'en_ZW',
    siteName: 'ZiMINDEX',
    title: 'The intelligence layer for everyday life in Zimbabwe',
    description: 'ZiMINDEX brings together the signals that shape how people live, spend and plan — turning fragmented information into a clearer understanding of the country and the realities of its households.',
    images: [SHARE_IMAGE],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'ZiMINDEX — the intelligence layer for everyday life in Zimbabwe',
    description: 'Prices, costs and signals that shape how households in Zimbabwe live, spend and plan.',
    images: [SHARE_IMAGE],
  },
  robots: { index: true, follow: true },
  icons: { icon: '/icon.svg', shortcut: '/favicon.ico' },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#ffffff' },
    { media: '(prefers-color-scheme: dark)', color: '#121212' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The pre-paint script below mutates this element, so the server markup
    // and the first client render legitimately differ.
    <html lang="en" suppressHydrationWarning>
      <head>
        {/*
          Applies the stored theme before the first paint. A React effect
          would run after the browser has already painted, which is exactly
          the flash of the wrong theme this avoids. Deliberately tiny, and
          it fails silently where storage is blocked — the CSS media query
          is then still in charge.
        */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "(function(){try{var t=localStorage.getItem('liz-theme');" +
              "if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t);}catch(e){}})()",
          }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Inter:opsz,wght@14..32,400;14..32,500;14..32,600;14..32,700;14..32,800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body>
        <a href="#main" className="skip-link">Skip to content</a>
        {children}
      </body>
    </html>
  )
}
