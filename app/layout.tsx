import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'Bearing', appleWebApp: { capable: true, title: 'Bearing', statusBarStyle: 'black-translucent' } }

// phones: no pinch or double-tap zoom of the page (two fingers zoom the camera), drawn under the notch
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#1d2a22' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-neutral-900 text-neutral-100 antialiased">{children}</body>
    </html>
  )
}
