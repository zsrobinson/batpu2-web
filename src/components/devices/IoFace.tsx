// The front of BatPU-2's I/O unit (layout in src/core/face.ts), drawn on a
// canvas in block units so the proportions match the build in Minecraft.
//
// Lamps are drawn here as flat squares with a thin darker edge, in colours
// measured from footage of the real CPU; no Minecraft textures are used.

import { Maximize2, Minimize2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { FACE_H, FACE_W, LAMP_COLORS, faceBlocks } from '@/core/face'
import { emulator } from '@/lib/emulator'
import { useEmulator } from '@/lib/hooks'
import type { ScreenStyle } from '@/lib/store'
import { cn } from '@/lib/utils'

interface Props {
  style: ScreenStyle
  className?: string
}

export function IoFace({ style, className }: Props) {
  const outer = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [fullscreen, setFullscreen] = useState(false)
  const [box, setBox] = useState({ w: 0, h: 0 })

  useEffect(() => {
    const el = wrap.current
    if (!el) return
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect()
      setBox({ w: Math.floor(r.width), h: Math.floor(r.height) })
    })
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    const cv = canvas.current
    if (!cv || box.w <= 0 || box.h <= 0) return
    const dpr = window.devicePixelRatio || 1
    const b = Math.max(2, Math.floor(Math.min((box.w * dpr) / FACE_W, (box.h * dpr) / FACE_H)))
    cv.width = b * FACE_W
    cv.height = b * FACE_H
    cv.style.width = `${(b * FACE_W) / dpr}px`
    cv.style.height = `${(b * FACE_H) / dpr}px`
    const ctx = cv.getContext('2d') as CanvasRenderingContext2D
    const edge = Math.max(1, Math.round(b * 0.12))
    const drawn = new Int8Array(FACE_W * FACE_H).fill(-1)
    let lastVersion = -1
    const draw = () => {
      const m = emulator.machine
      if (m.displayVersion === lastVersion) return
      lastVersion = m.displayVersion
      const blocks = faceBlocks({ visible: m.visible, shownChars: m.shownChars, numberText: m.numberText() })
      for (let i = 0; i < blocks.length; i++) {
        const s = blocks[i]
        if (drawn[i] === s) continue
        drawn[i] = s
        const x = (i % FACE_W) * b
        const y = Math.floor(i / FACE_W) * b
        if (s === 0) {
          ctx.fillStyle = LAMP_COLORS.frame
          ctx.fillRect(x, y, b, b)
          continue
        }
        const on = s === 2
        if (style === 'flat') {
          ctx.fillStyle = on ? LAMP_COLORS.onPane : LAMP_COLORS.offPane
          ctx.fillRect(x, y, b, b)
          continue
        }
        ctx.fillStyle = on ? LAMP_COLORS.onEdge : LAMP_COLORS.offEdge
        ctx.fillRect(x, y, b, b)
        ctx.fillStyle = on ? LAMP_COLORS.onPane : LAMP_COLORS.offPane
        ctx.fillRect(x + edge, y + edge, b - edge * 2, b - edge * 2)
      }
    }
    draw()
    return emulator.subscribe(draw)
  }, [box, style])

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === outer.current)
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void outer.current?.requestFullscreen?.()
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
      ref={outer}
      className={cn('group/screen relative flex min-h-0 items-center justify-center', fullscreen && 'bg-[#131313] p-4', className)}
    >
      <div ref={wrap} className="flex h-full w-full min-h-0 items-center justify-center">
        <canvas
          ref={canvas}
          role="img"
          aria-label="BatPU-2 displays: character display, number display and 32 by 32 screen"
          data-testid="screen"
          className="shadow-[0_18px_40px_-18px_rgb(0_0_0/0.55)] dark:outline dark:outline-white/10"
        />
      </div>
      <DisplayText />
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

/** The displays' contents as text, for screen readers and tests. */
function DisplayText() {
  useEmulator()
  const m = emulator.machine
  const chars = m.charText()
  const shown = chars.replace(/_+$/, '').trimEnd()
  const num = m.numberText()
  return (
    <div className="sr-only">
      <div role="img" aria-label={shown ? `Character display: ${shown}` : 'Character display: empty'} data-testid="char-display" data-text={chars} />
      <div role="img" aria-label={num === '' ? 'Number display: blank' : `Number display: ${num}`} data-testid="number-display" data-text={num} />
    </div>
  )
}
