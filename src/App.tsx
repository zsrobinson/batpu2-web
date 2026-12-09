import { Suspense, lazy, useEffect } from 'react'
import { useThemeEffect } from '@/components/AppHeader'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { assembleAndLoad, importFromHash, openFirstProgram } from '@/lib/actions'
import { useRoute } from '@/lib/router'
import { useApp } from '@/lib/store'
import { IdePage } from '@/pages/Ide'

// The content pages load on demand.
const ReferencePage = lazy(() => import('@/pages/Reference').then((m) => ({ default: m.ReferencePage })))
const MinecraftPage = lazy(() => import('@/pages/Minecraft').then((m) => ({ default: m.MinecraftPage })))
const AboutPage = lazy(() => import('@/pages/About').then((m) => ({ default: m.AboutPage })))
const NotFoundPage = lazy(() => import('@/pages/NotFound').then((m) => ({ default: m.NotFoundPage })))

const TITLES: Record<string, string> = {
  '/': 'BatPU-2 Web',
  '/reference': 'Reference · BatPU-2 Web',
  '/minecraft': 'Run it in Minecraft · BatPU-2 Web',
  '/about': 'About · BatPU-2 Web',
  'not-found': 'Page not found · BatPU-2 Web',
}

let started = false
function start() {
  if (started) return
  started = true
  const state = useApp.getState()
  const shared = importFromHash()
  if (!shared) {
    if (state.programs.length === 0) {
      void openFirstProgram()
    } else if (!state.programs.some((p) => p.id === state.currentId)) {
      state.openProgram(state.programs[0].id)
    }
  }
  assembleAndLoad({ quiet: true })
  window.addEventListener('hashchange', () => {
    if (importFromHash()) assembleAndLoad({ quiet: true })
  })
}

export default function App() {
  useThemeEffect()
  const route = useRoute()
  useEffect(start, [])
  useEffect(() => {
    document.title = TITLES[route] ?? 'BatPU-2 Web'
  }, [route])
  return (
    <TooltipProvider delay={400}>
      {route === '/' && <IdePage />}
      <Suspense fallback={null}>
        {route === '/reference' && <ReferencePage />}
        {route === '/minecraft' && <MinecraftPage />}
        {route === '/about' && <AboutPage />}
        {route === 'not-found' && <NotFoundPage />}
      </Suspense>
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}
