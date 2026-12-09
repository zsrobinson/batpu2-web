import { Component, type ReactNode } from 'react'
import { flushSave } from '@/lib/store'

interface State {
  error: Error | null
}

/** Shows what went wrong instead of a blank page; programs are already saved. */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch() {
    flushSave()
  }

  render() {
    if (!this.state.error) return this.props.children
    return (
      <div className="flex min-h-dvh items-center justify-center p-6">
        <div className="flex max-w-md flex-col gap-3">
          <h1 className="text-lg font-semibold">BatPU-2 Web hit an error</h1>
          <p className="text-sm text-muted-foreground">
            Your programs are saved in this browser. Reload to carry on; if it happens again, the details below say where.
          </p>
          <pre className="max-h-48 overflow-auto rounded-xl bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{String(this.state.error.message)}</pre>
          <button
            type="button"
            className="h-9 self-start rounded-2xl bg-primary px-4 text-sm font-medium text-primary-foreground"
            onClick={() => location.reload()}
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
