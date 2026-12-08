import { Component, type ErrorInfo, type ReactNode } from 'react';

/** Last-resort boundary so a render crash shows a reload screen instead of a blank page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="alert"
        className="flex min-h-screen flex-col items-center justify-center gap-4 bg-bg-primary p-8 text-center text-text-primary"
      >
        <h1 className="text-2xl font-semibold">Something went wrong</h1>
        <p className="max-w-md text-text-secondary">
          This screen hit an unexpected error. Reload to try again. If it keeps happening, contact
          Cullinos support at cullinos@rkyves.com.
        </p>
        <button
          type="button"
          className="rounded-lg border border-line px-4 py-2 text-sm hover:bg-hover"
          onClick={() => window.location.reload()}
        >
          Reload
        </button>
      </div>
    );
  }
}
