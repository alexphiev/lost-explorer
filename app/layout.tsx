import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'Bearing', appleWebApp: { capable: true, title: 'Bearing', statusBarStyle: 'black-translucent' } }

// phones: drawn under the notch (the game keeps its controls inside the safe area); page zoom stays allowed here
export const viewport: Viewport = { width: 'device-width', initialScale: 1, viewportFit: 'cover', themeColor: '#1d2a22' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="bg-neutral-900 text-neutral-100 antialiased">{children}</body>
    </html>
  )
}
