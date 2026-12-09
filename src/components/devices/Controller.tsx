// The on-screen controller. Multi-touch: each finger presses whatever button
// it is over, and can slide between buttons (a thumb rolling across the
// D-pad). Buttons light up while held from the keyboard or a touch.

import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp } from 'lucide-react'
import { useCallback, useRef } from 'react'
import { CONTROLLER } from '@/core/isa'
import { emulator } from '@/lib/emulator'
import { useEmulator } from '@/lib/hooks'
import { cn } from '@/lib/utils'

const BIT = Object.fromEntries(CONTROLLER.map((b) => [b.id, b])) as Record<string, (typeof CONTROLLER)[number]>

function keysHint(id: string) {
  return BIT[id].keys.join(' / ')
}

interface PadButtonProps {
  id: string
  pressed: boolean
  className?: string
  children: React.ReactNode
  shape?: 'dpad' | 'round' | 'pill'
}

function PadButton({ id, pressed, className, children, shape = 'round' }: PadButtonProps) {
  const b = BIT[id]
  return (
    <button
      type="button"
      data-bit={b.bit}
      aria-label={`${b.label} (${keysHint(id)})`}
      aria-pressed={pressed}
      title={`${b.label} — ${keysHint(id)}`}
      className={cn(
        'flex touch-none items-center justify-center font-medium select-none outline-none transition-[background-color,box-shadow,transform] duration-75',
        'focus-visible:ring-3 focus-visible:ring-ring/40',
        shape === 'dpad' && 'bg-secondary text-secondary-foreground',
        shape === 'round' && 'rounded-full bg-secondary text-secondary-foreground',
        shape === 'pill' && 'rounded-full bg-secondary px-3 text-xs text-secondary-foreground',
        pressed &&
          'bg-lamp-on text-[#2b1a05] shadow-[0_0_0_1px_rgb(0_0_0/0.1),0_0_18px_-2px_var(--lamp-on)] translate-y-px',
        className,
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

export function Controller({ className, size = 'md' }: { className?: string; size?: 'md' | 'lg' }) {
  useEmulator()
  const bits = emulator.machine.controller
  const root = useRef<HTMLDivElement>(null)
  const is = (id: string) => (bits & BIT[id].bit) !== 0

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
  const d = 'size-full'
  const ab = lg ? 'size-16 text-lg' : 'size-11'

  return (
    <div
      ref={root}
      className={cn(
        'touch-none select-none',
        lg ? 'grid grid-cols-[auto_1fr_auto] items-center gap-x-2 gap-y-3' : 'flex items-center justify-between gap-4',
        className,
      )}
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
      <div
        className={cn(
          'grid shrink-0 gap-0.5',
          lg ? 'grid-cols-[repeat(3,3.25rem)] grid-rows-[repeat(3,3.25rem)]' : 'grid-cols-[repeat(3,2.5rem)] grid-rows-[repeat(3,2.5rem)]',
        )}
      >
        <span />
        <PadButton id="up" pressed={is('up')} shape="dpad" className={cn(d, 'rounded-t-xl')}>
          <ChevronUp />
        </PadButton>
        <span />
        <PadButton id="left" pressed={is('left')} shape="dpad" className={cn(d, 'rounded-l-xl')}>
          <ChevronLeft />
        </PadButton>
        <span className={cn(d, 'bg-secondary')} />
        <PadButton id="right" pressed={is('right')} shape="dpad" className={cn(d, 'rounded-r-xl')}>
          <ChevronRight />
        </PadButton>
        <span />
        <PadButton id="down" pressed={is('down')} shape="dpad" className={cn(d, 'rounded-b-xl')}>
          <ChevronDown />
        </PadButton>
        <span />
      </div>
      <div
        className={cn(
          'flex min-w-0 items-center gap-2',
          lg ? 'col-span-3 row-start-2 justify-center gap-4' : 'flex-col self-end pb-1',
        )}
      >
        <div className="flex gap-2">
          <PadButton id="select" pressed={is('select')} shape="pill" className={lg ? 'h-8' : 'h-7'}>
            Select
          </PadButton>
          <PadButton id="start" pressed={is('start')} shape="pill" className={lg ? 'h-8' : 'h-7'}>
            Start
          </PadButton>
        </div>
        <span className="font-mono text-[11px] text-muted-foreground tabular-nums" aria-live="off">
          {bits.toString(2).padStart(8, '0')}
        </span>
      </div>
      <div className={cn('relative flex shrink-0 gap-2', lg && 'col-start-3 row-start-1')}>
        <PadButton id="b" pressed={is('b')} className={cn(ab, 'mt-6')}>
          B
        </PadButton>
        <PadButton id="a" pressed={is('a')} className={ab}>
          A
        </PadButton>
      </div>
    </div>
  )
}
