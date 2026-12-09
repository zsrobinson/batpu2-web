import { describe, expect, it } from 'vitest'
import { FACE_H, FACE_W, faceBlocks } from '../../src/core/face'

const blank = { visible: new Uint8Array(1024), shownChars: [] as number[], numberText: '' }
const at = (b: Uint8Array, x: number, y: number) => b[y * FACE_W + x]

describe('the I/O face', () => {
  it('has the measured proportions: 68 × 82 blocks with a 64-block screen', () => {
    const b = faceBlocks(blank)
    expect(b.length).toBe(FACE_W * FACE_H)
    // Screen corners are lamps; the frame around them isn't.
    expect(at(b, 2, 16)).toBe(1)
    expect(at(b, 65, 79)).toBe(1)
    expect(at(b, 1, 16)).toBe(0)
    expect(at(b, 66, 79)).toBe(0)
    expect(at(b, 2, 15)).toBe(0)
    // Unlit lamps: 64×64 screen + 10×15 characters + 2 + 3×13 number lamps.
    expect(b.filter((v) => v === 1).length).toBe(64 * 64 + 150 + 2 + 39)
  })

  it('draws screen pixel (0, 0) at the bottom left as 2×2 lamps', () => {
    const visible = new Uint8Array(1024)
    visible[0] = 1
    const b = faceBlocks({ ...blank, visible })
    expect([at(b, 2, 78), at(b, 3, 78), at(b, 2, 79), at(b, 3, 79)]).toEqual([2, 2, 2, 2])
    expect(b.filter((v) => v === 2).length).toBe(4)
  })

  it('draws characters as 3×5 lamps', () => {
    const b = faceBlocks({ ...blank, shownChars: [8] }) // H
    const rows = [0, 1, 2, 3, 4].map((y) => [0, 1, 2].map((x) => (at(b, 2 + x, 2 + y) === 2 ? '#' : '.')).join(''))
    expect(rows).toEqual(['#.#', '#.#', '###', '#.#', '#.#'])
  })

  it('draws -128 with the minus sign and right-aligned digits', () => {
    const b = faceBlocks({ ...blank, numberText: '-128' })
    expect([at(b, 52, 4), at(b, 53, 4)]).toEqual([2, 2])
    // "1" lights the right column of the first digit.
    expect([0, 1, 2, 3, 4].map((y) => at(b, 57, 2 + y))).toEqual([2, 2, 2, 2, 2])
    expect(at(b, 55, 2)).toBe(1)
    // The digits' centre holes are never lamps.
    expect(at(b, 64, 3)).toBe(0)
    expect(faceBlocks({ ...blank, numberText: '7' }).filter((v) => v === 2).length).toBe(7)
  })
})
