import { describe, expect, it } from 'vitest'
import { LEGACY_PREFIX, migrateLegacyKeys } from '../../src/lib/store'

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(k: string) {
    return this.map.get(k) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(k: string) {
    this.map.delete(k)
  }
  setItem(k: string, v: string) {
    this.map.set(k, v)
  }
}

describe('storage keys from before the rename', () => {
  it('moves old values to the new keys once and removes the old ones', () => {
    const s = new MemoryStorage()
    s.setItem(`${LEGACY_PREFIX}.programs.v1`, '[{"id":"a"}]')
    s.setItem(`${LEGACY_PREFIX}.current.v1`, '"a"')
    s.setItem(`${LEGACY_PREFIX}.settings.v1`, '{"theme":"dark"}')
    migrateLegacyKeys(s)
    expect(s.getItem('batpu2.programs.v1')).toBe('[{"id":"a"}]')
    expect(s.getItem('batpu2.current.v1')).toBe('"a"')
    expect(s.getItem('batpu2.settings.v1')).toBe('{"theme":"dark"}')
    expect(s.getItem(`${LEGACY_PREFIX}.programs.v1`)).toBeNull()
    expect(s.length).toBe(3)
  })

  it('never overwrites data already saved under the new keys', () => {
    const s = new MemoryStorage()
    s.setItem('batpu2.programs.v1', '[{"id":"new"}]')
    s.setItem(`${LEGACY_PREFIX}.programs.v1`, '[{"id":"old"}]')
    migrateLegacyKeys(s)
    expect(s.getItem('batpu2.programs.v1')).toBe('[{"id":"new"}]')
    expect(s.getItem(`${LEGACY_PREFIX}.programs.v1`)).toBeNull()
  })

  it('does nothing when there is nothing old', () => {
    const s = new MemoryStorage()
    migrateLegacyKeys(s)
    expect(s.length).toBe(0)
  })
})
