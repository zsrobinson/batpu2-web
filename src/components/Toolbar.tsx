import { ChevronDown, Gauge, Hammer, Pause, Play, RotateCcw, Settings2, StepForward, Redo2 } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Kbd } from '@/components/ui/kbd'
import { Label } from '@/components/ui/label'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { assembleAndLoad } from '@/lib/actions'
import { MAX_SPEED, MIN_SPEED, SPEED_PRESETS, type Speed, type Status, emulator } from '@/lib/emulator'
import { useEmulator } from '@/lib/hooks'
import { type ScreenStyle, useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const MOD = isMac ? '⌘' : 'Ctrl'

function ToolButton({
  label,
  shortcut,
  children,
  ...props
}: React.ComponentProps<typeof Button> & { label: string; shortcut?: string }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={label} {...props} />}>{children}</TooltipTrigger>
      <TooltipContent className="flex items-center gap-2">
        {label}
        {shortcut && <Kbd>{shortcut}</Kbd>}
      </TooltipContent>
    </Tooltip>
  )
}

export function RunControls({ compact = false }: { compact?: boolean }) {
  useEmulator()
  const status = emulator.status
  const running = status === 'running'
  const empty = status === 'empty'
  const runLabel = running ? 'Pause' : status === 'fault' ? 'Resume' : status === 'halted' ? 'Run again' : 'Run'
  return (
    <div className="flex items-center gap-1.5">
      <ToolButton
        label="Assemble and load"
        shortcut={`${MOD} S`}
        variant="outline"
        size={compact ? 'icon' : 'default'}
        onClick={() => assembleAndLoad()}
        data-testid="assemble"
      >
        <Hammer />
        {!compact && 'Assemble'}
      </ToolButton>
      <ToolButton
        label={runLabel}
        shortcut={`${MOD} Enter`}
        size={compact ? 'icon' : 'default'}
        className={cn('min-w-[5.5rem] bg-redstone text-redstone-foreground hover:bg-redstone/85', compact && 'min-w-0')}
        onClick={() => {
          if (empty && !assembleAndLoad({ quiet: true })) return
          emulator.toggleRun()
        }}
        data-testid="run"
      >
        {running ? <Pause /> : <Play />}
        {!compact && runLabel}
      </ToolButton>
      <ToolButton label="Step" shortcut="F10" variant="ghost" size="icon" disabled={empty} onClick={() => emulator.step()} data-testid="step">
        <StepForward />
      </ToolButton>
      <ToolButton
        label="Step over call"
        shortcut="F8"
        variant="ghost"
        size="icon"
        disabled={empty || running}
        onClick={() => emulator.stepOverCall()}
        data-testid="step-over"
      >
        <Redo2 />
      </ToolButton>
      <ToolButton label="Reset" shortcut={`${MOD} ⇧ Enter`} variant="ghost" size="icon" disabled={empty} onClick={() => emulator.reset()} data-testid="reset">
        <RotateCcw />
      </ToolButton>
    </div>
  )
}

// Exponential slider: position 0..1000 maps to 1..100000 per second.
const toPos = (ips: number) => Math.round((Math.log10(Math.min(Math.max(ips, 1), MAX_SPEED)) / 5) * 1000)
const fromPos = (pos: number) => {
  const v = 10 ** ((pos / 1000) * 5)
  return v < 10 ? Math.round(v * 10) / 10 : v < 1000 ? Math.round(v) : Math.round(v / 10) * 10
}

export function formatSpeed(s: Speed): string {
  if (s === 'max') return 'Max'
  if (s < 10) return `${s.toLocaleString('en-US', { maximumFractionDigits: 1 })}/s`
  return `${Math.round(s).toLocaleString('en-US')}/s`
}

export function SpeedControl({ className }: { className?: string }) {
  const speed = useApp((s) => s.settings.speed)
  const setSettings = useApp((s) => s.setSettings)
  // The typed value while the field has focus; otherwise the setting.
  const [draft, setDraft] = useState<string | null>(null)
  const set = (v: Speed) => setSettings({ speed: v })
  const commitDraft = () => {
    const n = Number(draft)
    if (draft !== null && Number.isFinite(n) && n > 0) set(Math.min(Math.max(n, MIN_SPEED), MAX_SPEED))
    setDraft(null)
  }
  const isMax = speed === 'max'
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <Gauge className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <Slider
        className="shrink-0 data-horizontal:w-28 lg:data-horizontal:w-36"
        min={0}
        max={1000}
        step={1}
        value={[isMax ? 1000 : toPos(speed)]}
        onValueChange={(v) => set(fromPos(Array.isArray(v) ? v[0] : (v as number)))}
        aria-label="Speed, instructions per second"
        disabled={isMax}
      />
      <div className="relative">
        <Input
          className="h-8 w-[5.5rem] pr-7 text-right font-mono text-[13px] tabular-nums"
          inputMode="decimal"
          aria-label="Instructions per second"
          value={isMax ? 'Max' : (draft ?? String(speed))}
          disabled={isMax}
          onFocus={(e) => {
            setDraft(String(speed))
            e.currentTarget.select()
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            e.stopPropagation()
          }}
          data-testid="speed-input"
        />
        <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground">/s</span>
      </div>
      <Popover>
        <PopoverTrigger render={<Button variant="ghost" size="sm" className="gap-0.5 px-2" aria-label="Speed presets" />}>
          Presets
          <ChevronDown className="size-3.5 text-muted-foreground" />
        </PopoverTrigger>
        <PopoverContent align="end" className="w-72 p-1.5">
          <div className="flex flex-col">
            {SPEED_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                className="flex flex-col items-start rounded-xl px-2.5 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                onClick={() => set(p.value)}
              >
                <span className="flex w-full justify-between text-sm">
                  {p.label}
                  <span className="font-mono text-muted-foreground">{formatSpeed(p.value)}</span>
                </span>
                <span className="text-xs text-muted-foreground">{p.note}</span>
              </button>
            ))}
            <div className="my-1 h-px bg-border" />
            {[100, 1000, 10_000, 100_000].map((v) => (
              <button
                key={v}
                type="button"
                className="flex justify-between rounded-xl px-2.5 py-1.5 text-sm hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
                onClick={() => set(v)}
              >
                {v.toLocaleString('en-US')} per second
              </button>
            ))}
            <button
              type="button"
              className="flex flex-col items-start rounded-xl px-2.5 py-1.5 text-left hover:bg-muted focus-visible:bg-muted focus-visible:outline-none"
              onClick={() => set('max')}
            >
              <span className="text-sm">Max</span>
              <span className="text-xs text-muted-foreground">As fast as this browser can go</span>
            </button>
          </div>
        </PopoverContent>
      </Popover>
      <Button
        variant={isMax ? 'secondary' : 'ghost'}
        size="sm"
        className="px-2"
        aria-pressed={isMax}
        onClick={() => set(isMax ? 1000 : 'max')}
        title="Run as fast as this browser can"
        data-testid="speed-max"
      >
        Max
      </Button>
    </div>
  )
}

const STATUS_TEXT: Record<Status, string> = {
  empty: 'No program loaded',
  ready: 'Ready',
  running: 'Running',
  paused: 'Paused',
  breakpoint: 'Breakpoint',
  halted: 'Halted',
  fault: 'Stopped on a fault',
}

export function StatusPill({ className }: { className?: string }) {
  useEmulator()
  const s = emulator.status
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium whitespace-nowrap',
        s === 'running' && 'bg-lamp-on/20 text-foreground',
        s === 'fault' && 'bg-redstone-soft text-redstone',
        s === 'halted' && 'bg-muted text-foreground',
        (s === 'paused' || s === 'breakpoint' || s === 'ready') && 'bg-muted text-foreground',
        s === 'empty' && 'text-muted-foreground',
        className,
      )}
      data-testid="status"
      data-status={s}
      aria-live="polite"
    >
      <span
        className={cn(
          'size-2 rounded-full',
          s === 'running' && 'bg-lamp-on shadow-[0_0_6px_var(--lamp-on)] motion-safe:animate-pulse',
          s === 'fault' && 'bg-redstone',
          s === 'breakpoint' && 'bg-redstone',
          s === 'halted' && 'bg-foreground/60',
          (s === 'paused' || s === 'ready') && 'bg-foreground/30',
          s === 'empty' && 'bg-muted-foreground/30',
        )}
      />
      {STATUS_TEXT[s]}
    </span>
  )
}

export function SettingsPopover({ withSpeed = false }: { withSpeed?: boolean }) {
  const settings = useApp((s) => s.settings)
  const setSettings = useApp((s) => s.setSettings)
  const [seedDraft, setSeedDraft] = useState(settings.rngSeed === null ? '' : String(settings.rngSeed))
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="ghost" size="icon" aria-label="Run settings" data-testid="settings" />}>
        <Settings2 />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80" initialFocus={(type) => type === 'keyboard'}>
        <div className="flex flex-col gap-4 text-sm">
          {withSpeed && (
            <div className="flex flex-col gap-2">
              <span>Speed</span>
              <SpeedControl className="flex-wrap" />
            </div>
          )}
          <div className="flex items-start justify-between gap-3">
            <Label htmlFor="set-follow" className="flex flex-col items-start gap-0.5">
              Follow the executing line
              <span className="text-xs font-normal text-muted-foreground">Scrolls the editor to the current instruction</span>
            </Label>
            <Switch id="set-follow" checked={settings.follow} onCheckedChange={(v) => setSettings({ follow: v })} />
          </div>
          <div className="flex items-start justify-between gap-3">
            <Label htmlFor="set-faults" className="flex flex-col items-start gap-0.5">
              Pause on faults
              <span className="text-xs font-normal text-muted-foreground">
                Stack overflow, RET on an empty stack, bad character codes, a full character buffer. Off: keep running and count warnings.
              </span>
            </Label>
            <Switch
              id="set-faults"
              checked={settings.faultPolicy === 'pause'}
              onCheckedChange={(v) => setSettings({ faultPolicy: v ? 'pause' : 'warn' })}
            />
          </div>
          <div className="flex items-start justify-between gap-3">
            <Label htmlFor="set-latch" className="flex flex-col items-start gap-0.5">
              Buffer button presses
              <span className="text-xs font-normal text-muted-foreground">
                A, B, Select and Start stay pressed until the program reads the controller, as on the real CPU. Off: only while held, as in
                Batpu2-VM.
              </span>
            </Label>
            <Switch id="set-latch" checked={settings.buttonLatch} onCheckedChange={(v) => setSettings({ buttonLatch: v })} />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="set-seed" className="flex flex-col items-start gap-0.5">
              Random seed
              <span className="text-xs font-normal text-muted-foreground">Blank for a new random stream each run; a number repeats the same one</span>
            </Label>
            <Input
              id="set-seed"
              inputMode="numeric"
              placeholder="Random"
              value={seedDraft}
              onChange={(e) => setSeedDraft(e.target.value)}
              onBlur={() => {
                const t = seedDraft.trim()
                const n = Number(t)
                if (t === '') setSettings({ rngSeed: null })
                else if (Number.isInteger(n)) setSettings({ rngSeed: n })
                else setSeedDraft(settings.rngSeed === null ? '' : String(settings.rngSeed))
              }}
              onKeyDown={(e) => e.stopPropagation()}
            />
          </div>
          <div className="flex items-center justify-between gap-3">
            <span>Screen</span>
            <ToggleGroup
              value={[settings.screenStyle]}
              onValueChange={(v) => v[0] && setSettings({ screenStyle: v[0] as ScreenStyle })}
              variant="outline"
              size="sm"
              aria-label="Screen style"
            >
              <ToggleGroupItem value="lamp">Lamps</ToggleGroupItem>
              <ToggleGroupItem value="flat">Flat</ToggleGroupItem>
            </ToggleGroup>
          </div>
        </div>
      </PopoverContent>
    </Popover>
  )
}
