"use client";

import React, { Component, ErrorInfo, ReactNode } from "react";
import { Card } from "@/components/ui";

interface ErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
  /** Показываемая ошибка для человека. */
  errorTitle?: string;
  errorMessage?: string;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

/**
 * Граница ошибок для изоляции падений в дочерних компонентах.
 *
 * Без неё ошибка в PatternCanvas или панели уронит всю страницу студии.
 * С границей — остальная часть интерфейса остаётся рабочей, а упавший
 * блок показывает понятное сообщение и кнопку «Попробовать снова».
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    this.props.onError?.(error, errorInfo);
    console.error("[ErrorBoundary] caught error:", error, errorInfo);
  }

  private reset = (): void => {
    this.setState({ hasError: false, error: null });
  };

  render(): ReactNode {
    if (this.state.hasError) {
      if (this.props.fallback) {
        return this.props.fallback;
      }

      return (
        <Card title={this.props.errorTitle ?? "Что-то пошло не так"} accent>
          <div className="space-y-3">
            <p className="text-sm text-thread">
              {this.props.errorMessage ?? "Этот блок не смог загрузиться. Остальная страница работает."}
            </p>
            {this.state.error && (
              <details className="text-xs text-ink-3">
                <summary>Детали ошибки</summary>
                <pre className="mt-1 p-2 rounded-plate bg-paper-hi overflow-auto">
                  {this.state.error.message}
                  {this.state.error.stack && `\n\n${this.state.error.stack}`}
                </pre>
              </details>
            )}
            <button
              type="button"
              className="btn"
              onClick={this.reset}
            >
              Попробовать снова
            </button>
          </div>
        </Card>
      );
    }

    return this.props.children;
  }
}

/**
 * Удобная обёртка для рендера с границей ошибок.
 */
export function withErrorBoundary<P extends object>(
  Component: React.ComponentType<P>,
  errorBoundaryProps?: Omit<ErrorBoundaryProps, "children">
): React.FC<P> {
  return function WithErrorBoundary(props: P) {
    return (
      <ErrorBoundary {...errorBoundaryProps}>
        <Component {...props} />
      </ErrorBoundary>
    );
  };
}