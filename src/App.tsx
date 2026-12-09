import { useEffect } from 'react'
import { useThemeEffect } from '@/components/AppHeader'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { EXAMPLES } from '@/examples'
import { assembleAndLoad, importFromHash } from '@/lib/actions'
import { useRoute } from '@/lib/router'
import { useApp } from '@/lib/store'
import { AboutPage } from '@/pages/About'
import { IdePage } from '@/pages/Ide'
import { MinecraftPage } from '@/pages/Minecraft'
import { ReferencePage } from '@/pages/Reference'

const TITLES: Record<string, string> = {
  '/': 'MattPU2',
  '/reference': 'Reference · MattPU2',
  '/minecraft': 'Run it in Minecraft · MattPU2',
  '/about': 'About · MattPU2',
}

let started = false
function start() {
  if (started) return
  started = true
  const state = useApp.getState()
  const shared = importFromHash()
  if (!shared) {
    if (state.programs.length === 0) {
      const hello = EXAMPLES[0]
      if (hello) state.createProgram(hello.name, hello.source)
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
    document.title = TITLES[route] ?? 'MattPU2'
  }, [route])
  return (
    <TooltipProvider delay={400}>
      {route === '/' && <IdePage />}
      {route === '/reference' && <ReferencePage />}
      {route === '/minecraft' && <MinecraftPage />}
      {route === '/about' && <AboutPage />}
      <Toaster position="bottom-right" />
    </TooltipProvider>
  )
}
