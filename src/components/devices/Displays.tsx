import { CHARSET, CHAR_COLUMNS } from '@/core/isa'
import { emulator } from '@/lib/emulator'
import { useEmulator } from '@/lib/hooks'
import { cn } from '@/lib/utils'
import { SevenSegment, SixteenSegment } from './Segments'

/** The 10-character display. */
export function CharDisplay({ className }: { className?: string }) {
  useEmulator()
  const shown = emulator.machine.shownChars
  const chars: string[] = []
  for (let i = 0; i < CHAR_COLUMNS; i++) chars.push(i < shown.length ? (CHARSET[shown[i]] ?? ' ') : ' ')
  const text = chars.join('')
  return (
    <div
      className={cn('flex h-full items-center gap-[3%] rounded-xl bg-device px-[4%] py-2.5 shadow-inner', className)}
      role="img"
      aria-label={text.trim() ? `Character display: ${text.trimEnd()}` : 'Character display: empty'}
      data-testid="char-display"
      data-text={emulator.machine.charText()}
    >
      {chars.map((c, i) => (
        <div key={i} className="flex h-full min-w-0 flex-1 items-center justify-center">
          <SixteenSegment char={c} />
        </div>
      ))}
    </div>
  )
}

/** The number display: up to four characters, right-aligned. */
export function NumberDisplay({ className }: { className?: string }) {
  useEmulator()
  const m = emulator.machine
  const text = m.numberText()
  const cells = text.padStart(4, ' ').slice(-4).split('')
  return (
    <div
      className={cn('relative flex h-full items-center gap-[4%] rounded-xl bg-device px-3 py-2.5 shadow-inner', className)}
      role="img"
      aria-label={text === '' ? 'Number display: blank' : `Number display: ${text}`}
      data-testid="number-display"
      data-text={text}
    >
      {cells.map((c, i) => (
        <div key={i} className="flex h-full min-w-0 flex-1 items-center justify-center">
          <SevenSegment char={c} />
        </div>
      ))}
      <span
        className={cn(
          'absolute right-2 bottom-0.5 font-mono text-[9px] tracking-wide',
          m.numberSigned ? 'text-device-foreground' : 'text-device-foreground/25',
        )}
      >
        ±
      </span>
    </div>
  )
}
