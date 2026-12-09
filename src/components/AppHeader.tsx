import { BookOpen, Box, Info, Menu, Monitor, Moon, SquareCode, Sun } from 'lucide-react'
import { useEffect } from 'react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { useMediaQuery } from '@/lib/hooks'
import { type Route, linkClick, navigate, useRoute } from '@/lib/router'
import { type Theme, useApp } from '@/lib/store'
import { cn } from '@/lib/utils'

/** The mark: a lit redstone lamp, four panes. */
export function LampMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <rect x="1" y="1" width="22" height="22" rx="4" fill="#8a4b12" />
      <rect x="3" y="3" width="18" height="18" rx="2.5" fill="#ffb547" />
      <path d="M12 3v18M3 12h18" stroke="#b5641a" strokeWidth="2" />
      <rect x="4.5" y="4.5" width="5.5" height="5.5" rx="1" fill="#fff1c4" opacity="0.8" />
    </svg>
  )
}

const NAV: { to: Route; label: string; icon: typeof BookOpen }[] = [
  { to: '/', label: 'Editor', icon: SquareCode },
  { to: '/reference', label: 'Reference', icon: BookOpen },
  { to: '/minecraft', label: 'In Minecraft', icon: Box },
  { to: '/about', label: 'About', icon: Info },
]

/** Applies the theme to <html>, following the system when set to 'system'. */
export function useThemeEffect() {
  const theme = useApp((s) => s.settings.theme)
  const systemDark = useMediaQuery('(prefers-color-scheme: dark)')
  const dark = theme === 'dark' || (theme === 'system' && systemDark)
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light'
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0a0a0a' : '#ffffff')
  }, [dark])
}

export function ThemeMenu() {
  const theme = useApp((s) => s.settings.theme)
  const setSettings = useApp((s) => s.setSettings)
  const Icon = theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Theme: ${theme}`} data-testid="theme" />}>
        <Icon />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-40">
        <DropdownMenuRadioGroup value={theme} onValueChange={(v) => setSettings({ theme: v as Theme })}>
          <DropdownMenuRadioItem value="system">
            <Monitor /> System
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="light">
            <Sun /> Light
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon /> Dark
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AppHeader({ children }: { children?: React.ReactNode }) {
  const route = useRoute()
  return (
    <header className="flex h-12 shrink-0 items-center gap-2 border-b px-3 md:px-4">
      <a href="/" onClick={linkClick} className="flex shrink-0 items-center gap-2 rounded-lg pr-1 outline-none focus-visible:ring-3 focus-visible:ring-ring/40">
        <LampMark className="size-6" />
        <span className="text-[15px] font-semibold tracking-tight">BatPU-2 Web</span>
      </a>
      <div className="flex min-w-0 flex-1 items-center gap-2">{children}</div>
      <nav aria-label="Pages" className="hidden items-center gap-0.5 md:flex">
        {NAV.map((n) => (
          <a
            key={n.to}
            href={n.to}
            onClick={linkClick}
            aria-current={route === n.to ? 'page' : undefined}
            className={cn(
              'rounded-xl px-2.5 py-1.5 text-sm text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40',
              route === n.to && 'text-foreground',
            )}
          >
            {n.label}
          </a>
        ))}
      </nav>
      <ThemeMenu />
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" className="md:hidden" aria-label="Pages" />}>
          <Menu />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          {NAV.map((n) => (
            <DropdownMenuItem key={n.to} onClick={() => navigate(n.to)}>
              <n.icon /> {n.label}
            </DropdownMenuItem>
          ))}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={() => navigate('/reference#shortcuts')}>Keyboard shortcuts</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </header>
  )
}
