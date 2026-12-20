import React from 'react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  /** Optional concise title shown on recovery screen. */
  title?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/**
 * Top-level React ErrorBoundary preventing transient render exceptions from
 * blanking the entire studio or standalone player.
 */
export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || '发生未知渲染错误',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    // Keep lightweight diagnostics in console without polluting UI
    console.error('[ErrorBoundary]', error, info.componentStack);
  }

  private handleRetry = (): void => {
    this.setState({ hasError: false, message: '' });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const title = this.props.title ?? '界面渲染遇到问题';

    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-slate-50 px-4 py-8 text-slate-900">
        <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <div className="space-y-1">
            <h1 className="text-base font-semibold text-slate-900">{title}</h1>
            <p className="text-xs leading-relaxed text-slate-600">
              应用已拦截异常以保护当前数据。你可以尝试恢复视图，或刷新页面继续使用。
            </p>
          </div>
          {this.state.message && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-700 break-words">
              {this.state.message}
            </div>
          )}
          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="inline-flex min-h-[36px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              尝试恢复
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex min-h-[36px] items-center justify-center rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
            >
              刷新页面
            </button>
          </div>
        </div>
      </div>
    );
  }
}
