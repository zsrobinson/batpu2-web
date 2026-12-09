// A small writer (and reader, for tests) for Minecraft's binary NBT format.

export type NbtValue =
  | { type: 'byte'; value: number }
  | { type: 'short'; value: number }
  | { type: 'int'; value: number }
  | { type: 'string'; value: string }
  | { type: 'byteArray'; value: Uint8Array }
  | { type: 'list'; elementType: NbtTagName; value: NbtValue[] }
  | { type: 'compound'; value: [string, NbtValue][] }

export type NbtTagName = NbtValue['type'] | 'end'

const TAG_ID: Record<NbtTagName, number> = {
  end: 0,
  byte: 1,
  short: 2,
  int: 3,
  string: 8,
  byteArray: 7,
  list: 9,
  compound: 10,
}
const TAG_NAME: Record<number, NbtTagName> = Object.fromEntries(
  Object.entries(TAG_ID).map(([k, v]) => [v, k as NbtTagName]),
)

export const nbt = {
  byte: (value: number): NbtValue => ({ type: 'byte', value }),
  short: (value: number): NbtValue => ({ type: 'short', value }),
  int: (value: number): NbtValue => ({ type: 'int', value }),
  string: (value: string): NbtValue => ({ type: 'string', value }),
  byteArray: (value: Uint8Array): NbtValue => ({ type: 'byteArray', value }),
  list: (elementType: NbtTagName, value: NbtValue[]): NbtValue => ({ type: 'list', elementType, value }),
  compound: (value: [string, NbtValue][]): NbtValue => ({ type: 'compound', value }),
}

class Writer {
  private buf = new Uint8Array(1024)
  private view = new DataView(this.buf.buffer)
  length = 0

  private ensure(n: number) {
    if (this.length + n <= this.buf.length) return
    let size = this.buf.length * 2
    while (size < this.length + n) size *= 2
    const next = new Uint8Array(size)
    next.set(this.buf.subarray(0, this.length))
    this.buf = next
    this.view = new DataView(next.buffer)
  }
  u8(v: number) {
    this.ensure(1)
    this.view.setUint8(this.length, v & 0xff)
    this.length += 1
  }
  i16(v: number) {
    this.ensure(2)
    this.view.setInt16(this.length, v)
    this.length += 2
  }
  i32(v: number) {
    this.ensure(4)
    this.view.setInt32(this.length, v)
    this.length += 4
  }
  bytes(b: Uint8Array) {
    this.ensure(b.length)
    this.buf.set(b, this.length)
    this.length += b.length
  }
  str(s: string) {
    // Java's modified UTF-8 matches UTF-8 for the strings we write.
    const b = new TextEncoder().encode(s)
    this.ensure(2)
    this.view.setUint16(this.length, b.length)
    this.length += 2
    this.bytes(b)
  }
  result(): Uint8Array {
    return this.buf.slice(0, this.length)
  }
}

function writePayload(w: Writer, v: NbtValue): void {
  switch (v.type) {
    case 'byte':
      w.u8(v.value)
      break
    case 'short':
      w.i16(v.value)
      break
    case 'int':
      w.i32(v.value)
      break
    case 'string':
      w.str(v.value)
      break
    case 'byteArray':
      w.i32(v.value.length)
      w.bytes(v.value)
      break
    case 'list':
      w.u8(TAG_ID[v.elementType])
      w.i32(v.value.length)
      for (const item of v.value) writePayload(w, item)
      break
    case 'compound':
      for (const [name, child] of v.value) {
        w.u8(TAG_ID[child.type])
        w.str(name)
        writePayload(w, child)
      }
      w.u8(0)
      break
  }
}

/** Serializes a named root compound (uncompressed). */
export function writeNbt(rootName: string, root: NbtValue): Uint8Array {
  const w = new Writer()
  w.u8(TAG_ID[root.type])
  w.str(rootName)
  writePayload(w, root)
  return w.result()
}

/** Parses uncompressed NBT (the subset of tags above). */
export function readNbt(data: Uint8Array): { name: string; value: NbtValue } {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  let p = 0
  const str = () => {
    const n = view.getUint16(p)
    p += 2
    const s = new TextDecoder().decode(data.subarray(p, p + n))
    p += n
    return s
  }
  const payload = (id: number): NbtValue => {
    const t = TAG_NAME[id]
    switch (t) {
      case 'byte':
        return nbt.byte(view.getInt8(p++))
      case 'short': {
        const v = view.getInt16(p)
        p += 2
        return nbt.short(v)
      }
      case 'int': {
        const v = view.getInt32(p)
        p += 4
        return nbt.int(v)
      }
      case 'string':
        return nbt.string(str())
      case 'byteArray': {
        const n = view.getInt32(p)
        p += 4
        const v = data.slice(p, p + n)
        p += n
        return nbt.byteArray(v)
      }
      case 'list': {
        const et = view.getUint8(p++)
        const n = view.getInt32(p)
        p += 4
        const items: NbtValue[] = []
        for (let i = 0; i < n; i++) items.push(payload(et))
        return nbt.list(TAG_NAME[et], items)
      }
      case 'compound': {
        const entries: [string, NbtValue][] = []
        for (;;) {
          const cid = view.getUint8(p++)
          if (cid === 0) break
          const name = str()
          entries.push([name, payload(cid)])
        }
        return nbt.compound(entries)
      }
      default:
        throw new Error(`Unsupported NBT tag ${id}`)
    }
  }
  const id = view.getUint8(p++)
  const name = str()
  return { name, value: payload(id) }
}
