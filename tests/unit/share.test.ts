import { describe, expect, it } from 'vitest'
import { decodeShare, encodeShare } from '../../src/core/share'
import { parsePyInt0, parsePyInt10 } from '../../src/core/pyint'

describe('share links', () => {
  it('round-trips a program', () => {
    const program = { name: 'Snake ✓', source: 'ldi r1 "a"\n// ünïcode\n'.repeat(50) }
    const hash = encodeShare(program)
    expect(hash).toMatch(/^share=[A-Za-z0-9_-]+$/)
    expect(decodeShare(`#${hash}`)).toEqual(program)
  })

  it('ignores other hashes and garbage', () => {
    expect(decodeShare('#foo')).toBeNull()
    expect(decodeShare('#share=AAAA')).toBeNull()
  })
})

describe('Python int parsing', () => {
  it.each([
    ['0', 0], ['00', 0], ['0_0', 0], ['-0', 0], ['42', 42], ['1_000', 1000], ['0x1f', 31], ['0X1F', 31], ['0x_f', 15],
    ['0b101', 5], ['0o17', 15], ['-0x80', -128], ['-5', -5],
  ])('int(%s, 0) = %s', (s, v) => expect(parsePyInt0(s)).toBe(v))

  it.each(['010', '0x', '1__0', '1_', '_1', '0b2', '0o8', '-', '--1', '1.5', '0x__f', ''])('int(%s, 0) fails', (s) =>
    expect(parsePyInt0(s)).toBeNull(),
  )

  it('int() in base 10 allows leading zeros and + but not prefixes', () => {
    expect(parsePyInt10('007')).toBe(7)
    expect(parsePyInt10('+5')).toBe(5)
    expect(parsePyInt10('-1_0')).toBe(-10)
    expect(parsePyInt10('0x10')).toBeNull()
  })
})
