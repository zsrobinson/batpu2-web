// Share links: the program's source, deflated and base64url-encoded into the
// URL hash, so nothing is stored on a server.

import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate'

function toBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function fromBase64Url(s: string): Uint8Array {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export interface SharedProgram {
  name: string
  source: string
}

/** The hash fragment (without '#') for a program. */
export function encodeShare(program: SharedProgram): string {
  const payload = JSON.stringify({ v: 1, n: program.name, s: program.source })
  return `share=${toBase64Url(deflateSync(strToU8(payload), { level: 9 }))}`
}

/** Reads a program from a hash fragment, or null if it isn't a share link. */
export function decodeShare(hash: string): SharedProgram | null {
  const h = hash.startsWith('#') ? hash.slice(1) : hash
  const m = /(?:^|&)share=([A-Za-z0-9_-]+)/.exec(h)
  if (!m) return null
  try {
    const json = JSON.parse(strFromU8(inflateSync(fromBase64Url(m[1]))))
    if (json?.v !== 1 || typeof json.s !== 'string') return null
    return { name: typeof json.n === 'string' && json.n ? json.n : 'Shared program', source: json.s }
  } catch {
    return null
  }
}
