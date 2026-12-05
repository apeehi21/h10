import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    if (import.meta.env.DEV) {
      console.error('Application ErrorBoundary caught:', error, info);
    }
  }

  render(): ReactNode {
    if (this.state.hasError) {
      let friendly = 'An unexpected error occurred. Please reload to continue.';
      if (import.meta.env.DEV && this.state.message) {
        friendly = this.state.message;
        try {
          const parsed = JSON.parse(this.state.message) as { error?: string };
          if (parsed.error) {
            friendly = parsed.error;
          }
        } catch {
          // Plain error message
        }
      }

      return (
        <div className="fixed inset-0 bg-[#121024] text-[#fbf7ef] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#18142e] border border-amber-200/20 p-6 space-y-4 shadow-2xl">
            <h1 className="font-display text-xl font-bold text-amber-300">
              Something went wrong
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed break-words">
              {friendly}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-[#19142c] font-display font-bold text-sm cursor-pointer"
            >
              Reload World
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
