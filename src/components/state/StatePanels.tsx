import { useEffect, useRef, useState } from 'react'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { PORT_BY_ADDRESS, STACK_DEPTH } from '@/core/isa'
import { emulator } from '@/lib/emulator'
import { useEmulatorThrottled } from '@/lib/hooks'
import { type NumberBase, useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

export function formatByte(v: number, base: NumberBase): string {
  if (base === 'hex') return v.toString(16).toUpperCase().padStart(2, '0')
  if (base === 'bin') return v.toString(2).padStart(8, '0')
  return String(v)
}

function parseByte(s: string): number | null {
  const t = s.trim().toLowerCase()
  let v: number
  if (/^-?\d+$/.test(t)) v = Number(t)
  else if (/^0x[0-9a-f]+$/.test(t)) v = Number.parseInt(t.slice(2), 16)
  else if (/^0b[01]+$/.test(t)) v = Number.parseInt(t.slice(2), 2)
  else return null
  if (v < -128 || v > 255) return null
  return v & 0xff
}

/** A value that can be edited in place while the machine isn't running. */
function EditableByte({
  value,
  changed,
  base,
  label,
  onCommit,
  className,
}: {
  value: number
  changed: boolean
  base: NumberBase
  label: string
  onCommit: ((v: number) => void) | null
  className?: string
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState('')
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (editing) input.current?.select()
  }, [editing])
  if (editing && onCommit) {
    const commit = () => {
      const v = parseByte(draft)
      if (v !== null) onCommit(v)
      setEditing(false)
    }
    return (
      <input
        ref={input}
        aria-label={`Edit ${label}`}
        className={cn('w-full min-w-0 rounded-md bg-background px-1 font-mono text-[12px] outline-none ring-2 ring-ring/50', className)}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit()
          if (e.key === 'Escape') setEditing(false)
          e.stopPropagation()
        }}
      />
    )
  }
  return (
    <button
      type="button"
      disabled={!onCommit}
      aria-label={`${label} = ${value}${onCommit ? ', click to edit' : ''}`}
      title={onCommit ? `${label}: ${value} (click to edit)` : `${label}: ${value}`}
      onClick={() => {
        setDraft(String(value))
        setEditing(true)
      }}
      className={cn(
        'w-full min-w-0 rounded-md px-1 text-right font-mono text-[12px] tabular-nums transition-colors disabled:cursor-default',
        onCommit && 'hover:bg-muted',
        value === 0 && !changed && 'text-muted-foreground/60',
        changed && 'bg-lamp-on/25 text-foreground',
        className,
      )}
    >
      {formatByte(value, base)}
    </button>
  )
}

export function BaseToggle() {
  const base = useApp((s) => s.settings.numberBase)
  const setSettings = useApp((s) => s.setSettings)
  return (
    <ToggleGroup
      value={[base]}
      onValueChange={(v) => v[0] && setSettings({ numberBase: v[0] as NumberBase })}
      size="sm"
      variant="outline"
      aria-label="Number base"
    >
      <ToggleGroupItem value="dec" aria-label="Decimal" className="px-2 font-mono text-xs">
        Dec
      </ToggleGroupItem>
      <ToggleGroupItem value="hex" aria-label="Hexadecimal" className="px-2 font-mono text-xs">
        Hex
      </ToggleGroupItem>
      <ToggleGroupItem value="bin" aria-label="Binary" className="px-2 font-mono text-xs">
        Bin
      </ToggleGroupItem>
    </ToggleGroup>
  )
}

export function Section({ title, aside, children, className }: { title: string; aside?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn('flex shrink-0 flex-col gap-2', className)} aria-label={title}>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-medium text-muted-foreground">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  )
}

function canEdit() {
  return emulator.status !== 'running' && emulator.status !== 'empty'
}

export function CpuPanel() {
  useEmulatorThrottled()
  const base = useApp((s) => s.settings.numberBase)
  const m = emulator.machine
  const editable = canEdit()
  const flag = (name: string, on: boolean, was: boolean) => (
    <div
      className={cn(
        'flex items-center gap-1.5 rounded-lg px-2 py-1 font-mono text-[12px]',
        on ? 'bg-redstone-soft text-redstone' : 'bg-muted text-muted-foreground',
        on !== was && 'ring-1 ring-lamp-on',
      )}
      title={`${name} flag: ${on ? 'set' : 'clear'}`}
    >
      <span className={cn('size-1.5 rounded-full', on ? 'bg-redstone' : 'bg-muted-foreground/40')} />
      {name}
    </div>
  )
  return (
    <div className="flex flex-col gap-4">
      <Section title="CPU">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-[13px]">
          <dt className="text-muted-foreground">PC</dt>
          <dd className="font-mono tabular-nums" data-testid="pc">
            {m.pc} <span className="text-muted-foreground">/ 0x{m.pc.toString(16).padStart(3, '0')}</span>
          </dd>
          <dt className="text-muted-foreground">Flags</dt>
          <dd className="flex gap-1.5">
            {flag('Z', m.zero, emulator.prevZero)}
            {flag('C', m.carry, emulator.prevCarry)}
          </dd>
          <dt className="text-muted-foreground">Cycles</dt>
          <dd className="font-mono tabular-nums">{m.cycles.toLocaleString('en-US')}</dd>
        </dl>
      </Section>
      <Section title="Registers" aside={<BaseToggle />}>
        <div className={cn('grid gap-x-2 gap-y-1', base === 'bin' ? 'grid-cols-2' : 'grid-cols-4')} data-testid="registers">
          {Array.from(m.regs).map((v, i) => (
            <div key={i} className="flex min-w-0 items-center gap-1">
              <span className="w-6 shrink-0 font-mono text-[11px] text-muted-foreground">r{i}</span>
              <EditableByte
                value={v}
                changed={v !== emulator.prevRegs[i]}
                base={base}
                label={`r${i}`}
                onCommit={editable && i !== 0 ? (nv) => {
                  m.regs[i] = nv
                  emulator.prevRegs[i] = nv
                  emulator.notify()
                } : null}
              />
            </div>
          ))}
        </div>
      </Section>
    </div>
  )
}

export function RamPanel() {
  useEmulatorThrottled()
  const base = useApp((s) => s.settings.numberBase)
  const m = emulator.machine
  const editable = canEdit()
  const cols = base === 'bin' ? 4 : 8
  const rows = Math.ceil(240 / cols)
  return (
    <Section title="RAM" className="shrink-0">
      <div className="h-72 overflow-auto rounded-xl border bg-card p-1.5" data-testid="ram">
        <table className="w-full border-separate border-spacing-0 font-mono text-[12px]">
          <tbody>
            {Array.from({ length: rows }, (_, r) => (
              <tr key={r}>
                <th scope="row" className="w-8 pr-1 text-left text-[11px] font-normal text-muted-foreground tabular-nums">
                  {r * cols}
                </th>
                {Array.from({ length: cols }, (_, c) => {
                  const a = r * cols + c
                  if (a >= 240) return <td key={c} />
                  return (
                    <td key={c} className="p-px">
                      <EditableByte
                        value={m.ram[a]}
                        changed={m.ram[a] !== emulator.prevRam[a]}
                        base={base}
                        label={`RAM ${a}`}
                        onCommit={editable ? (nv) => {
                          m.ram[a] = nv
                          emulator.prevRam[a] = nv
                          emulator.notify()
                        } : null}
                      />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Section>
  )
}

export function StackPanel() {
  useEmulatorThrottled()
  const m = emulator.machine
  const labelAt = emulator.program?.labelAt
  const entries = [...m.stack].reverse()
  return (
    <Section
      title="Call stack"
      aside={
        <span className={cn('font-mono text-[12px] tabular-nums', m.stack.length >= STACK_DEPTH ? 'text-redstone' : 'text-muted-foreground')}>
          {m.stack.length}/{STACK_DEPTH}
        </span>
      }
    >
      {entries.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Empty</p>
      ) : (
        <ol className="flex flex-col gap-0.5 font-mono text-[12px]" data-testid="stack">
          {entries.map((ret, i) => {
            // The call that pushed this return address sits at ret - 1.
            const callAt = (ret + 1023) & 1023
            const target = m.rom[callAt] >>> 12 === 12 ? m.rom[callAt] & 1023 : null
            const name = target !== null ? labelAt?.get(target) : undefined
            return (
              <li key={i} className="flex justify-between gap-2 rounded-md px-1.5 py-0.5 odd:bg-muted/60">
                <span className="truncate">{name ?? (target !== null ? `→ ${target}` : '?')}</span>
                <span className="text-muted-foreground">returns to {ret}{labelAt?.get(ret) ? ` ${labelAt.get(ret)}` : ''}</span>
              </li>
            )
          })}
        </ol>
      )}
    </Section>
  )
}

export function PortLogPanel() {
  useEmulatorThrottled(150)
  const base = useApp((s) => s.settings.numberBase)
  const log = emulator.machine.portLog().slice(-24).reverse()
  return (
    <Section title="Port I/O" aside={<span className="text-[12px] text-muted-foreground">latest first</span>}>
      {log.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">No port reads or writes yet</p>
      ) : (
        <ol className="flex flex-col font-mono text-[12px]" data-testid="port-log">
          {log.map((e, i) => (
            <li key={i} className="grid grid-cols-[3.2rem_1fr_auto] gap-2 rounded-md px-1.5 py-0.5 odd:bg-muted/60">
              <span className="text-muted-foreground tabular-nums">@{e.pc}</span>
              <span className="truncate">
                <span className={e.store ? 'text-syn-port' : 'text-syn-condition'}>{e.store ? 'STR' : 'LOD'}</span>{' '}
                {PORT_BY_ADDRESS.get(e.port)?.name ?? e.port}
              </span>
              <span className="tabular-nums">{formatByte(e.value, base)}</span>
            </li>
          ))}
        </ol>
      )}
    </Section>
  )
}
