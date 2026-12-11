import { AppHeader } from '@/components/AppHeader'
import { Kbd } from '@/components/ui/kbd'
import { MOD } from '@/components/Toolbar'
import {
  CHARSET,
  CONDITION_DOCS,
  CONDITION_GROUPS,
  CONTROLLER,
  ENCODING_FIELDS,
  INSTRUCTIONS,
  type Opcode,
  PORTS,
} from '@/core/isa'
import { cn } from '@/lib/utils'

export function Page({ title, children, toc }: { title: string; children: React.ReactNode; toc?: { id: string; label: string }[] }) {
  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <AppHeader />
      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-10 px-4 py-8 md:px-8 md:py-12">
        {toc && (
          <nav aria-label="On this page" className="sticky top-8 hidden h-fit w-44 shrink-0 lg:block">
            <ul className="flex flex-col gap-1 text-sm">
              {toc.map((t) => (
                <li key={t.id}>
                  <a href={`#${t.id}`} className="block rounded-lg px-2 py-1 text-muted-foreground hover:bg-muted hover:text-foreground">
                    {t.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        )}
        <main className="min-w-0 flex-1">
          <h1 className="mb-8 text-3xl font-semibold tracking-tight">{title}</h1>
          <div className="flex flex-col gap-12">{children}</div>
        </main>
      </div>
      <SiteFooter />
    </div>
  )
}

export function SiteFooter() {
  return (
    <footer className="border-t px-4 py-6 text-sm text-muted-foreground md:px-8">
      <div className="mx-auto flex max-w-6xl flex-wrap gap-x-6 gap-y-2">
        <span>
          BatPU-2 by{' '}
          <a className="underline underline-offset-2 hover:text-foreground" href="https://github.com/mattbatwings/BatPU-2">
            mattbatwings
          </a>
        </span>
        <span>
          Based on{' '}
          <a className="underline underline-offset-2 hover:text-foreground" href="https://github.com/AdoHTQ/Batpu2-VM">
            Batpu2-VM
          </a>{' '}
          by AdoHTQ
        </span>
        <a className="underline underline-offset-2 hover:text-foreground" href="/about">
          About BatPU-2 Web
        </a>
      </div>
    </footer>
  )
}

export function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-4 scroll-mt-6 text-xl font-semibold tracking-tight">
      <a href={`#${id}`} className="hover:underline">
        {children}
      </a>
    </h2>
  )
}

function Table({ head, rows, className }: { head: string[]; rows: React.ReactNode[][]; className?: string }) {
  return (
    <div className={cn('overflow-x-auto rounded-2xl border', className)}>
      <table className="w-full min-w-[50rem] text-left text-sm">
        <thead className="bg-muted/50 text-muted-foreground">
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className="px-3 py-2 font-medium whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t align-top">
              {r.map((c, j) => (
                <td key={j} className="px-3 py-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

const mono = (s: React.ReactNode) => <code className="font-mono text-[13px] whitespace-nowrap">{s}</code>

export const SHORTCUTS: [string[], string][] = [
  [[`${MOD}`, 'S'], 'Assemble and load (also F5)'],
  [[`${MOD}`, 'Enter'], 'Run, pause or resume'],
  [['F10'], 'Step one instruction'],
  [['F8'], 'Step over a CAL'],
  [[`${MOD}`, 'Shift', 'Enter'], 'Reset'],
  [['F9'], 'Toggle a breakpoint on the cursor’s line (in the editor)'],
  [['F12'], 'Go to the label or define under the cursor (or Ctrl/⌘-click)'],
  [[`${MOD}`, 'Space'], 'Show completions'],
  [[`${MOD}`, 'F'], 'Find in the editor'],
  [['F'], 'Full screen display (outside the editor)'],
]

export function ReferencePage() {
  const toc = [
    { id: 'instructions', label: 'Instructions' },
    { id: 'encoding', label: 'Encoding' },
    { id: 'pseudo', label: 'Pseudo-instructions' },
    { id: 'conditions', label: 'Conditions and flags' },
    { id: 'memory', label: 'Memory and registers' },
    { id: 'ports', label: 'Ports' },
    { id: 'characters', label: 'Characters' },
    { id: 'controller', label: 'Controller and keys' },
    { id: 'syntax', label: 'Assembly syntax' },
    { id: 'shortcuts', label: 'Keyboard shortcuts' },
  ]
  const real = INSTRUCTIONS.filter((d) => d.opcode !== undefined)
  const pseudo = INSTRUCTIONS.filter((d) => d.opcode === undefined)
  return (
    <Page title="BatPU-2 reference" toc={toc}>
      <section>
        <H2 id="instructions">Instructions</H2>
        <Table
          head={['Opcode', 'Mnemonic', 'Operands', 'Does', 'Flags']}
          rows={real.map((d) => [
            mono(`${d.opcode} · ${(d.opcode as number).toString(2).padStart(4, '0')}`),
            <strong key="m" className="font-mono">
              {d.mnemonic}
            </strong>,
            mono(d.operands.map((o) => (o.optional ? `[${o.name}]` : o.name)).join(' ') || '—'),
            <span key="d">
              {d.summary} <span className="font-mono text-[13px] text-muted-foreground">{d.pseudocode !== '—' && d.pseudocode}</span>
            </span>,
            d.flags,
          ])}
        />
      </section>
      <section>
        <H2 id="encoding">Encoding</H2>
        <p className="mb-4 max-w-prose text-sm text-muted-foreground">
          Every instruction is one 16-bit word. Bits 15–12 are the opcode. A, B and C are register numbers, I an 8-bit immediate (−128 to 255 in
          assembly, stored as a byte), D a 10-bit address, F the condition and O a signed 4-bit offset (−8 to 7).
        </p>
        <Table
          head={['Mnemonic', '15 – 12 · 11 – 8 · 7 – 4 · 3 – 0']}
          rows={(Object.entries(ENCODING_FIELDS) as [Opcode, string][]).map(([op, f]) => [mono(op.toUpperCase()), mono(f)])}
        />
      </section>
      <section>
        <H2 id="pseudo">Pseudo-instructions</H2>
        <Table
          head={['Write', 'Assembles to', 'Does']}
          rows={pseudo.map((d) => [
            mono(`${d.mnemonic} ${d.operands.map((o) => o.name).join(' ')}`),
            mono(d.expands),
            <span key="d">
              {d.summary} <span className="font-mono text-[13px] text-muted-foreground">{d.pseudocode}</span>
            </span>,
          ])}
        />
      </section>
      <section>
        <H2 id="conditions">Conditions and flags</H2>
        <p className="mb-4 max-w-prose text-sm text-muted-foreground">
          ADD, SUB, NOR, AND, XOR and ADI (and the pseudo-instructions built on them) set the zero and carry flags. NOR, AND and XOR always clear
          carry. SUB sets carry when there is no borrow, that is when A ≥ B. RSH, LDI and every other instruction leave the flags alone.
        </p>
        <Table
          head={['Code', 'Spellings', 'Branches when']}
          rows={CONDITION_GROUPS.map((g, i) => [mono(i), mono(g.join('  ')), CONDITION_DOCS[i]])}
        />
      </section>
      <section>
        <H2 id="memory">Memory and registers</H2>
        <ul className="flex max-w-prose list-disc flex-col gap-1.5 pl-5 text-sm">
          <li>16 eight-bit registers, r0 to r15. r0 always reads 0.</li>
          <li>Instruction memory: 1024 words; the program counter is 10 bits and wraps from 1023 to 0. Unused words are NOPs.</li>
          <li>Data memory: 256 addresses. 0–239 are RAM, 240–255 are the ports below. Addresses wrap at 256.</li>
          <li>The call stack holds 16 return addresses. A 17th CAL drops the oldest; RET on an empty stack goes to 0. BatPU-2 Web pauses on both so you can see why.</li>
          <li>HLT stops the program. Run after a halt starts again from the beginning.</li>
        </ul>
      </section>
      <section>
        <H2 id="ports">Ports</H2>
        <Table
          head={['Address', 'Name', 'Use', 'Does']}
          rows={PORTS.map((p) => [mono(p.address), mono(p.name), p.direction === 'store' ? 'STR' : 'LOD', p.doc])}
        />
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">
          The screen is double-buffered: draw and clear pixels in the buffer, then store to buffer_screen to show it. Loads from write ports read 0;
          stores to read ports do nothing.
        </p>
      </section>
      <section>
        <H2 id="characters">Characters</H2>
        <div className="grid max-w-2xl grid-cols-5 gap-1.5 sm:grid-cols-10">
          {[...CHARSET].map((c, i) => (
            <div key={c} className="flex flex-col items-center rounded-xl border py-1.5">
              <span className="font-mono text-base">{c === ' ' ? '␣' : c}</span>
              <span className="font-mono text-[11px] text-muted-foreground">{i}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">
          Write a character as {mono('"A"')} or {mono("'a'")} (case doesn’t matter). The display holds 10 characters.
        </p>
      </section>
      <section>
        <H2 id="controller">Controller and keys</H2>
        <Table
          head={['Button', 'Bit', 'Value', 'Reads as 1', 'Keys']}
          rows={CONTROLLER.map((b, i) => [
            b.label,
            mono(7 - i),
            mono(b.bit),
            b.latched ? 'From a press until the next read' : 'While held',
            <span key="k" className="flex flex-wrap gap-1">
              {b.keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>,
          ])}
        />
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">
          Keys reach the controller when the editor doesn’t have focus. Press Escape, or click the screen, to leave the editor. W A S D, T, Y, J and
          K are the keys Batpu2-VM uses.
        </p>
        <p className="mt-3 max-w-prose text-sm text-muted-foreground">
          On the real CPU the D-pad is four pressure plates wired straight to port 255, so a direction reads as 1 only while you stand on it. A, B,
          Select and Start are buttons, and a button press is much shorter than an instruction, so each one sets a latch that stays on until the
          program loads from port 255; that load resets all four. Holding a button down counts as one press. To have every button read only
          while held, as in Batpu2-VM, turn off Buffer button presses in the run settings.
        </p>
      </section>
      <section>
        <H2 id="syntax">Assembly syntax</H2>
        <ul className="flex max-w-prose list-disc flex-col gap-1.5 pl-5 text-sm">
          <li>One instruction per line: the mnemonic, then operands separated by spaces. Case doesn’t matter.</li>
          <li>Comments start at the first {mono('/')}, {mono(';')} or {mono('#')} on a line.</li>
          <li>
            Labels start with a dot ({mono('.loop')}) and sit on their own line or before an instruction. They stand for the address of the next
            instruction.
          </li>
          <li>
            {mono('define name 42')} gives a name to a number. Labels and defines can be used before they appear; if one is defined twice, the last
            definition counts everywhere.
          </li>
          <li>
            Numbers are decimal, {mono('0x1F')}, {mono('0b101')} or {mono('0o17')}, optionally negative. Define values must be decimal.
          </li>
          <li>Port names, condition names and characters can be used anywhere a number can.</li>
          <li>LOD and STR take an optional offset; it defaults to 0.</li>
        </ul>
      </section>
      <section>
        <H2 id="shortcuts">Keyboard shortcuts</H2>
        <Table
          head={['Keys', 'Does']}
          rows={SHORTCUTS.map(([keys, what]) => [
            <span key="k" className="flex gap-1">
              {keys.map((k) => (
                <Kbd key={k}>{k}</Kbd>
              ))}
            </span>,
            what,
          ])}
        />
      </section>
    </Page>
  )
}
