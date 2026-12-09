import { useEffect, useState, useSyncExternalStore } from 'react'
import { emulator } from './emulator'

/** Re-renders on every emulator change. */
export function useEmulator(): number {
  return useSyncExternalStore(emulator.subscribe, emulator.getVersion)
}

/** Re-renders on emulator changes, at most every `ms` while running. */
export function useEmulatorThrottled(ms = 66): number {
  const [version, setVersion] = useState(emulator.version)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let last = 0
    const unsubscribe = emulator.subscribe(() => {
      const now = performance.now()
      if (!emulator.running || now - last >= ms) {
        last = now
        clearTimeout(timer)
        timer = undefined
        setVersion(emulator.version)
      } else if (timer === undefined) {
        timer = setTimeout(() => {
          timer = undefined
          last = performance.now()
          setVersion(emulator.version)
        }, ms - (now - last))
      }
    })
    return () => {
      clearTimeout(timer)
      unsubscribe()
    }
  }, [ms])
  return version
}

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(query).matches,
  )
}
