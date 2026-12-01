import type { Viewport } from 'next'
import GameLoader from './GameLoader'

// in the game only: no pinch or double-tap zoom of the page (two fingers zoom the camera)
export const viewport: Viewport = { width: 'device-width', initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: 'cover', themeColor: '#1d2a22' }

export default function PlayPage() {
  return (
    <main className="relative min-h-dvh w-full overflow-hidden bg-[#1d2a22]">
      <GameLoader />
    </main>
  )
}
