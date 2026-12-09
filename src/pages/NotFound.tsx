import { linkClick } from '@/lib/router'
import { Page } from './Reference'

export function NotFoundPage() {
  return (
    <Page title="Page not found">
      <section className="max-w-prose text-sm leading-relaxed" data-testid="not-found">
        <p>
          There’s no page at <code className="rounded-md bg-muted px-1.5 py-0.5 font-mono text-[13px]">{location.pathname}</code>.
        </p>
        <p className="mt-4 flex flex-wrap gap-x-4 gap-y-2">
          <a href="/" onClick={linkClick} className="font-medium underline underline-offset-2 hover:text-redstone">
            Open the editor
          </a>
          <a href="/reference" onClick={linkClick} className="font-medium underline underline-offset-2 hover:text-redstone">
            Read the reference
          </a>
        </p>
      </section>
    </Page>
  )
}
