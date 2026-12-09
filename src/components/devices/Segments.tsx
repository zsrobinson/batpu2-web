// Segmented displays, drawn as SVG: a 16-segment cell for the character
// display and a 7-segment digit for the number display.

import { memo } from 'react'

const X0 = 5
const X1 = 20
const X2 = 35
const Y0 = 5
const Y1 = 32
const Y2 = 59

type Seg = [number, number, number, number]

const SEG16: Record<string, Seg> = {
  a1: [X0, Y0, X1, Y0],
  a2: [X1, Y0, X2, Y0],
  b: [X2, Y0, X2, Y1],
  c: [X2, Y1, X2, Y2],
  d1: [X0, Y2, X1, Y2],
  d2: [X1, Y2, X2, Y2],
  e: [X0, Y1, X0, Y2],
  f: [X0, Y0, X0, Y1],
  g1: [X0, Y1, X1, Y1],
  g2: [X1, Y1, X2, Y1],
  h: [X0, Y0, X1, Y1],
  i: [X1, Y0, X1, Y1],
  j: [X2, Y0, X1, Y1],
  k: [X1, Y1, X2, Y2],
  l: [X1, Y1, X1, Y2],
  m: [X1, Y1, X0, Y2],
}

const GLYPHS16: Record<string, string> = {
  A: 'a1 a2 b c e f g1 g2',
  B: 'a1 a2 b c d1 d2 i l g2',
  C: 'a1 a2 f e d1 d2',
  D: 'a1 a2 b c d1 d2 i l',
  E: 'a1 a2 f e d1 d2 g1',
  F: 'a1 a2 f e g1',
  G: 'a1 a2 f e d1 d2 c g2',
  H: 'f e b c g1 g2',
  I: 'a1 a2 i l d1 d2',
  J: 'b c d1 d2 e',
  K: 'f e g1 j k',
  L: 'f e d1 d2',
  M: 'f e b c h j',
  N: 'f e b c h k',
  O: 'a1 a2 b c d1 d2 e f',
  P: 'a1 a2 b f e g1 g2',
  Q: 'a1 a2 b c d1 d2 e f k',
  R: 'a1 a2 b f e g1 g2 k',
  S: 'a1 a2 f g1 g2 c d1 d2',
  T: 'a1 a2 i l',
  U: 'f e b c d1 d2',
  V: 'f e m j',
  W: 'f e b c m k',
  X: 'h j m k',
  Y: 'h j l',
  Z: 'a1 a2 j m d1 d2',
  '.': 'dot',
  '!': 'i dot',
  '?': 'a1 a2 b g2 dot',
  ' ': '',
}

/** Shortens a segment so neighbours don't touch. */
function trim([x1, y1, x2, y2]: Seg, by: number): Seg {
  const dx = x2 - x1
  const dy = y2 - y1
  const len = Math.hypot(dx, dy)
  const ux = (dx / len) * by
  const uy = (dy / len) * by
  return [x1 + ux, y1 + uy, x2 - ux, y2 - uy]
}

export const SixteenSegment = memo(function SixteenSegment({ char }: { char: string }) {
  const lit = new Set((GLYPHS16[char] ?? '').split(' '))
  return (
    <svg viewBox="0 0 40 64" className="h-full w-auto overflow-visible" aria-hidden="true">
      <g transform="skewX(-7) translate(4 0)" strokeLinecap="round">
        {Object.entries(SEG16).map(([name, seg]) => {
          const [x1, y1, x2, y2] = trim(seg, 3.2)
          const on = lit.has(name)
          return (
            <line
              key={name}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={3.4}
              className={on ? 'stroke-device-foreground' : 'stroke-device-foreground/[0.09]'}
              style={on ? { filter: 'drop-shadow(0 0 1.5px var(--lamp-on))' } : undefined}
            />
          )
        })}
        <circle
          cx={X1}
          cy={Y2 + 1}
          r={2.3}
          className={lit.has('dot') ? 'fill-device-foreground' : 'fill-device-foreground/[0.09]'}
        />
      </g>
    </svg>
  )
})

const SEG7: Record<string, Seg> = {
  a: [X0, Y0, X2, Y0],
  b: [X2, Y0, X2, Y1],
  c: [X2, Y1, X2, Y2],
  d: [X0, Y2, X2, Y2],
  e: [X0, Y1, X0, Y2],
  f: [X0, Y0, X0, Y1],
  g: [X0, Y1, X2, Y1],
}

const GLYPHS7: Record<string, string> = {
  '0': 'a b c d e f',
  '1': 'b c',
  '2': 'a b g e d',
  '3': 'a b g c d',
  '4': 'f g b c',
  '5': 'a f g c d',
  '6': 'a f g e c d',
  '7': 'a b c',
  '8': 'a b c d e f g',
  '9': 'a b c d f g',
  '-': 'g',
  ' ': '',
}

export const SevenSegment = memo(function SevenSegment({ char }: { char: string }) {
  const lit = new Set((GLYPHS7[char] ?? '').split(' '))
  return (
    <svg viewBox="0 0 40 64" className="h-full w-auto overflow-visible" aria-hidden="true">
      <g transform="skewX(-7) translate(4 0)" strokeLinecap="round">
        {Object.entries(SEG7).map(([name, seg]) => {
          const [x1, y1, x2, y2] = trim(seg, 3.4)
          const on = lit.has(name)
          return (
            <line
              key={name}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              strokeWidth={4.2}
              className={on ? 'stroke-device-foreground' : 'stroke-device-foreground/[0.09]'}
              style={on ? { filter: 'drop-shadow(0 0 1.5px var(--lamp-on))' } : undefined}
            />
          )
        })}
      </g>
    </svg>
  )
})
