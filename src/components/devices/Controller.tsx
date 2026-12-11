// The on-screen controller, styled after BatPU-2's NES-style controller in
// the Minecraft build: a light gray body, a dark face, a D-pad, Select and
// Start, and B and A on a light panel. Multi-touch: each finger presses
// whatever button it is over and can slide between buttons (a thumb rolling
// across the D-pad). Buttons light up in the lamp colour while held from the
// keyboard or a touch. With presses buffered, A, B, Select and Start stay dimly
// lit after they are let go until the program reads the controller.

import { useCallback, useRef } from 'react'
import { CONTROLLER } from '@/core/isa'
import { emulator } from '@/lib/emulator'
import { useEmulator } from '@/lib/hooks'
import { cn } from '@/lib/utils'

const BIT = Object.fromEntries(CONTROLLER.map((b) => [b.id, b])) as Record<string, (typeof CONTROLLER)[number]>

function keysHint(id: string) {
  return BIT[id].keys.join(' / ')
}

/** Lit like a lamp while pressed. */
const PRESSED = 'bg-[#f8d5a2] text-[#3a1d06] shadow-[0_0_14px_-2px_#f8d5a2]'
/** Let go, but the press is still waiting to be read. */
const WAITING = 'bg-[#8a7355] text-[#3a1d06]'

interface PadButtonProps {
  id: string
  pressed: boolean
  waiting?: boolean
  className?: string
  children?: React.ReactNode
}

function PadButton({ id, pressed, waiting = false, className, children }: PadButtonProps) {
  const b = BIT[id]
  return (
    <button
      type="button"
      data-bit={b.bit}
      data-waiting={waiting || undefined}
      aria-label={`${b.label} (${keysHint(id)})`}
      aria-pressed={pressed || waiting}
      title={`${b.label}: ${keysHint(id)}`}
      className={cn(
        'flex touch-none items-center justify-center select-none outline-none transition-[background-color,box-shadow] duration-75',
        'focus-visible:ring-3 focus-visible:ring-[#f2c48c]/70',
        className,
        waiting && WAITING,
        pressed && PRESSED,
      )}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
          e.preventDefault()
          e.stopPropagation()
          emulator.setTouch(-1000 - b.bit, b.bit)
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          e.stopPropagation()
          emulator.setTouch(-1000 - b.bit, 0)
        }
      }}
      onBlur={() => emulator.setTouch(-1000 - b.bit, 0)}
    >
      {children}
    </button>
  )
}

/** A D-pad arm's arrow. */
function Arrow({ dir }: { dir: 'up' | 'down' | 'left' | 'right' }) {
  const rot = { up: 0, right: 90, down: 180, left: 270 }[dir]
  return (
    <svg viewBox="0 0 10 10" className="size-[38%]" style={{ transform: `rotate(${rot}deg)` }} aria-hidden="true">
      <path d="M5 2 L8.5 7.5 H1.5 Z" fill="currentColor" />
    </svg>
  )
}

export function Controller({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) {
  useEmulator()
  const held = emulator.machine.buttonsHeld
  const latched = emulator.machine.controllerLatch & ~held
  const root = useRef<HTMLDivElement>(null)
  const is = (id: string) => (held & BIT[id].bit) !== 0
  const waits = (id: string) => (latched & BIT[id].bit) !== 0

  const bitAt = useCallback((x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-bit]')
    if (!el || !root.current?.contains(el)) return 0
    return Number(el.dataset.bit)
  }, [])

  const onPointer = (e: React.PointerEvent) => {
    if (e.type === 'pointerdown') {
      try {
        ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
      } catch {
        // No active pointer (synthetic events); the press still counts.
      }
      if (!(e.target as HTMLElement).closest('[data-bit]')) return
      e.preventDefault()
    }
    if (e.type === 'pointermove' && !(e.currentTarget as HTMLElement).hasPointerCapture(e.pointerId)) return
    if (e.type === 'pointermove' && e.pointerType === 'mouse' && e.buttons === 0) return
    emulator.setTouch(e.pointerId, bitAt(e.clientX, e.clientY))
  }
  const onPointerEnd = (e: React.PointerEvent) => emulator.setTouch(e.pointerId, 0)

  const lg = size === 'lg'
  const cell = lg ? 'grid-cols-[repeat(3,2.75rem)] grid-rows-[repeat(3,2.75rem)]' : 'grid-cols-[repeat(3,2.25rem)] grid-rows-[repeat(3,2.25rem)]'
  const arm = 'bg-[#161616] text-[#6e6e6e]'
  const round = lg ? 'size-11' : 'size-10'

  return (
    <div
      ref={root}
      className={cn('flex touch-none justify-center select-none', className)}
      onPointerDown={onPointer}
      onPointerMove={onPointer}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onLostPointerCapture={onPointerEnd}
      onContextMenu={(e) => e.preventDefault()}
      role="group"
      aria-label="Controller"
      data-testid="controller"
    >
      <div className="w-full max-w-[26rem] rounded-[14px] bg-[#c9c9c9] p-2 shadow-[inset_0_-3px_0_rgb(0_0_0/0.15),0_10px_24px_-14px_rgb(0_0_0/0.6)]">
        <div className="flex items-center justify-between gap-1.5 rounded-[8px] bg-[#2b2b2b] px-2.5 py-3 sm:gap-2 sm:px-4">
          <div className={cn('grid shrink-0', cell)}>
            <span />
            <PadButton id="up" pressed={is('up')} className={cn(arm, 'rounded-t-[4px]')}>
              <Arrow dir="up" />
            </PadButton>
            <span />
            <PadButton id="left" pressed={is('left')} className={cn(arm, 'rounded-l-[4px]')}>
              <Arrow dir="left" />
            </PadButton>
            <span className="bg-[#161616]" />
            <PadButton id="right" pressed={is('right')} className={cn(arm, 'rounded-r-[4px]')}>
              <Arrow dir="right" />
            </PadButton>
            <span />
            <PadButton id="down" pressed={is('down')} className={cn(arm, 'rounded-b-[4px]')}>
              <Arrow dir="down" />
            </PadButton>
            <span />
          </div>
          <div className="flex min-w-0 flex-col items-center gap-1.5 self-end pb-2">
            <div className="flex gap-2 text-[9px] font-semibold text-[#b9b9b9]">
              <span className="w-8 text-center sm:w-10">Select</span>
              <span className="w-8 text-center sm:w-10">Start</span>
            </div>
            <div className="flex gap-2 rounded-[6px] bg-[#c9c9c9]/90 p-1">
              <PadButton id="select" pressed={is('select')} waiting={waits('select')} className="relative h-3.5 w-8 rounded-full bg-[#202020] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] sm:w-10" />
              <PadButton id="start" pressed={is('start')} waiting={waits('start')} className="relative h-3.5 w-8 rounded-full bg-[#202020] after:absolute after:-inset-x-1 after:-inset-y-3 after:content-[''] sm:w-10" />
            </div>
          </div>
          <div className="flex shrink-0 flex-col items-center gap-1">
            <div className="flex gap-2 rounded-[6px] bg-[#e4e4e4] p-1 sm:gap-2.5 sm:p-2">
              <div className="flex flex-col items-center gap-0.5">
                <PadButton id="b" pressed={is('b')} waiting={waits('b')} className={cn(round, 'rounded-full bg-[#1c1c1c]')} />
                <span className="text-[10px] font-bold text-[#2b2b2b]">B</span>
              </div>
              <div className="flex flex-col items-center gap-0.5">
                <PadButton id="a" pressed={is('a')} waiting={waits('a')} className={cn(round, 'rounded-full bg-[#1c1c1c]')} />
                <span className="text-[10px] font-bold text-[#2b2b2b]">A</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
