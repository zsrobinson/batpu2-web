// The 32×32 lamp screen, drawn on a canvas. Lamps are drawn here (no
// Minecraft textures): a lattice-paned glass block that glows amber when lit.

import { Maximize2, Minimize2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { SCREEN_SIZE } from '@/core/isa'
import { emulator } from '@/lib/emulator'
import type { ScreenStyle } from '@/lib/store'
import { cn } from '@/lib/utils'

function lampSprite(size: number, on: boolean, style: ScreenStyle): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d') as CanvasRenderingContext2D
  if (style === 'flat') {
    const gap = Math.max(1, Math.round(size * 0.08))
    g.fillStyle = on ? '#ffb547' : '#2b2520'
    g.fillRect(gap / 2, gap / 2, size - gap, size - gap)
    return c
  }
  const s = size
  // Frame.
  g.fillStyle = on ? '#8a4b12' : '#191513'
  g.fillRect(0, 0, s, s)
  // Glass.
  const inset = Math.max(1, Math.round(s * 0.07))
  if (on) {
    const grad = g.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.62)
    grad.addColorStop(0, '#fff1c4')
    grad.addColorStop(0.45, '#ffc861')
    grad.addColorStop(1, '#e88a22')
    g.fillStyle = grad
  } else {
    const grad = g.createLinearGradient(0, 0, s, s)
    grad.addColorStop(0, '#3b322b')
    grad.addColorStop(1, '#2a231e')
    g.fillStyle = grad
  }
  g.fillRect(inset, inset, s - inset * 2, s - inset * 2)
  // Lattice: a cross and a ring of panes.
  if (s >= 8) {
    const lw = Math.max(1, Math.round(s * 0.06))
    g.fillStyle = on ? 'rgba(160, 80, 10, 0.55)' : 'rgba(10, 8, 6, 0.55)'
    const third = (s - inset * 2) / 3
    for (const k of [1, 2]) {
      const p = Math.round(inset + third * k - lw / 2)
      g.fillRect(p, inset, lw, s - inset * 2)
      g.fillRect(inset, p, s - inset * 2, lw)
    }
    // Highlight on the top-left edge.
    g.fillStyle = on ? 'rgba(255, 255, 255, 0.35)' : 'rgba(255, 255, 255, 0.06)'
    g.fillRect(inset, inset, s - inset * 2, Math.max(1, Math.round(s * 0.05)))
  }
  return c
}

interface Props {
  style: ScreenStyle
  className?: string
}

export function Screen({ style, className }: Props) {
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [size, setSize] = useState(0)

  // Track the available square size.
  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setSize(Math.floor(Math.min(r.width, r.height)))
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const cv = canvas.current
    if (!cv || size <= 0) return
    const dpr = window.devicePixelRatio || 1
    const cell = Math.max(2, Math.floor((size * dpr) / SCREEN_SIZE))
    const px = cell * SCREEN_SIZE
    cv.width = px
    cv.height = px
    cv.style.width = `${px / dpr}px`
    cv.style.height = `${px / dpr}px`
    const ctx = cv.getContext('2d') as CanvasRenderingContext2D
    const on = lampSprite(cell, true, style)
    const off = lampSprite(cell, false, style)
    const drawn = new Int8Array(SCREEN_SIZE * SCREEN_SIZE).fill(-1)
    let lastVersion = -1
    const draw = () => {
      const m = emulator.machine
      if (m.displayVersion === lastVersion) return
      lastVersion = m.displayVersion
      const vis = m.visible
      for (let y = 0; y < SCREEN_SIZE; y++) {
        for (let x = 0; x < SCREEN_SIZE; x++) {
          const v = vis[y * SCREEN_SIZE + x]
          const i = y * SCREEN_SIZE + x
          if (drawn[i] === v) continue
          drawn[i] = v
          // Row 0 is the bottom of the screen.
          ctx.drawImage(v ? on : off, x * cell, (SCREEN_SIZE - 1 - y) * cell)
        }
      }
    }
    draw()
    return emulator.subscribe(draw)
  }, [size, style])

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === wrap.current?.parentElement)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    const target = wrap.current?.parentElement
    if (!target) return
    if (document.fullscreenElement) void document.exitFullscreen()
    else void target.requestFullscreen?.()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'f' || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t?.closest('input, textarea, select, [contenteditable="true"], .cm-editor')) return
      e.preventDefault()
      toggleFullscreen()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [toggleFullscreen])

  return (
    <div
      className={cn(
        'group/screen relative flex min-h-0 items-center justify-center',
        fullscreen && 'bg-black p-6',
        className,
      )}
    >
      <div ref={wrap} className="flex h-full w-full min-h-0 items-center justify-center">
        <canvas
          ref={canvas}
          role="img"
          aria-label="32 by 32 lamp screen"
          data-testid="screen"
          className="rounded-md bg-[#191513] shadow-[0_0_0_1px_rgb(0_0_0/0.4),0_12px_40px_-12px_rgb(0_0_0/0.5)] [image-rendering:pixelated]"
        />
      </div>
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              variant="secondary"
              size="icon-sm"
              className="absolute top-2 right-2 opacity-0 transition-opacity group-hover/screen:opacity-100 focus-visible:opacity-100 max-md:opacity-80"
              onClick={toggleFullscreen}
              aria-label={fullscreen ? 'Exit full screen' : 'Full screen'}
            />
          }
        >
          {fullscreen ? <Minimize2 /> : <Maximize2 />}
        </TooltipTrigger>
        <TooltipContent>{fullscreen ? 'Exit full screen (F)' : 'Full screen (F)'}</TooltipContent>
      </Tooltip>
    </div>
  )
}
