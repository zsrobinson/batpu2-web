// The canonical machine state the Python reference also produces, and its CRC.

import type { Machine } from '../../src/core/cpu'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

export function crc32(data: Uint8Array): number {
  let c = 0xffffffff
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

const SIZE = 2 + 2 + 16 + 240 + 1 + 32 + 1024 * 2 + 2 + 1 + 10 + 10 + 4

export function stateBytes(m: Machine): Uint8Array {
  const out = new Uint8Array(SIZE)
  let p = 0
  out[p++] = (m.pc >> 8) & 0xff
  out[p++] = m.pc & 0xff
  out[p++] = m.zero ? 1 : 0
  out[p++] = m.carry ? 1 : 0
  out.set(m.regs, p)
  p += 16
  out.set(m.ram.subarray(0, 240), p)
  p += 240
  out[p++] = m.stack.length
  for (let i = 0; i < 16; i++) {
    const v = i < m.stack.length ? m.stack[i] : 0
    out[p++] = (v >> 8) & 0xff
    out[p++] = v & 0xff
  }
  out.set(m.pending, p)
  p += 1024
  out.set(m.visible, p)
  p += 1024
  out[p++] = m.pixelX
  out[p++] = m.pixelY
  out[p++] = m.chars.length
  for (let i = 0; i < 10; i++) out[p++] = i < m.chars.length ? m.chars[i] : 0
  const text = m.charText()
  for (let i = 0; i < 10; i++) out[p++] = text.charCodeAt(i)
  const num = m.numberText().padEnd(4, ' ')
  for (let i = 0; i < 4; i++) out[p++] = num.charCodeAt(i)
  return out
}

export const stateCrc = (m: Machine): string => crc32(stateBytes(m)).toString(16).padStart(8, '0')

export function stateJson(m: Machine) {
  return {
    pc: m.pc,
    zero: m.zero,
    carry: m.carry,
    regs: [...m.regs],
    ram: [...m.ram.subarray(0, 240)],
    stack: [...m.stack],
    text: m.charText(),
    num: m.numberText(),
    chars: m.chars.map((c) => ' ABCDEFGHIJKLMNOPQRSTUVWXYZ.!?'[c]).join(''),
    pixel: [m.pixelX, m.pixelY],
  }
}
