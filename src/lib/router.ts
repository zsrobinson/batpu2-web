// A tiny History API router: a few pages, no dependencies.

import { useSyncExternalStore } from 'react'

export type Route = '/' | '/reference' | '/minecraft' | '/about' | 'not-found'
export const ROUTES: Route[] = ['/', '/reference', '/minecraft', '/about']

const listeners = new Set<() => void>()
const notify = () => {
  for (const l of listeners) l()
}
if (typeof window !== 'undefined') window.addEventListener('popstate', notify)

function current(): Route {
  const p = location.pathname.replace(/\/+$/, '') || '/'
  if (p === '/index.html') return '/'
  return (ROUTES as string[]).includes(p) ? (p as Route) : 'not-found'
}

export function useRoute(): Route {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    current,
  )
}

export function navigate(to: string) {
  if (to === location.pathname + location.hash) return
  history.pushState(null, '', to)
  notify()
  const [, hash] = to.split('#')
  if (hash) requestAnimationFrame(() => document.getElementById(hash)?.scrollIntoView())
  else window.scrollTo(0, 0)
}

/** Click handler for in-app links (keeps modified clicks native). */
export function linkClick(e: React.MouseEvent<HTMLAnchorElement>) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
  const href = e.currentTarget.getAttribute('href')
  if (!href?.startsWith('/')) return
  e.preventDefault()
  navigate(href)
}
