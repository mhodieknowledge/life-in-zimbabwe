import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL('https://lifeinzim.co.zw'),
  title: {
    default: 'Life in Zim — what it actually costs to live in Zimbabwe',
    template: '%s · Life in Zim',
  },
  description:
    'Cost-of-living intelligence for Zimbabwe. What a household really spends, whether an income covers it, what is driving the change — with every figure sourced, dated and priced in the currency you actually earn.',
  openGraph: {
    type: 'website',
    siteName: 'Life in Zim',
    title: 'Life in Zim — what it actually costs to live in Zimbabwe',
    description:
      'Household cost models, affordability against official poverty lines, and honest data on what life in Zimbabwe costs.',
  },
  robots: { index: true, follow: true },
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#efe9df' },
    { media: '(prefers-color-scheme: dark)', color: '#14100c' },
  ],
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,600;9..144,700&family=Inter:wght@400;500;600;700&display=swap"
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
