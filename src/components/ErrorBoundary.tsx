import React from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, message: '' };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[100dvh] w-full flex items-center justify-center p-4 bg-[#030616] text-[#eef2ff]">
        <div className="w-full max-w-[440px] rounded-2xl bg-[#0a1133] border border-[#ff4b5c]/45 p-6 shadow-[0_24px_70px_rgba(0,0,0,0.85)] flex flex-col gap-4 text-center">
          <h1 className="font-display text-xl font-bold uppercase tracking-wider text-[#ff7b89]">
            Something went wrong
          </h1>
          <p className="text-xs text-[#9eb0f0] leading-relaxed break-words">
            {this.state.message}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--pac,#ffe94a)] text-[#06091c] font-display font-bold tracking-wide cursor-pointer"
          >
            Reload Game
          </button>
        </div>
      </div>
    );
  }
}
