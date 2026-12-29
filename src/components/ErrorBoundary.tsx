import React from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  ErrorBoundaryProps,
  ErrorBoundaryState
> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error) || "未知渲染异常",
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error("[MdEditor ErrorBoundary]", error, info.componentStack);
  }

  private handleReload = () => {
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  private handleRecover = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  render(): React.ReactNode {
    if (this.state.hasError) {
      return (
        <div className="inkmark-error-boundary" role="alert">
          <div className="inkmark-error-card">
            <div className="inkmark-error-icon">
              <AlertTriangle size={28} />
            </div>
            <h2>界面遇到了意外错误</h2>
            <p className="inkmark-error-desc">
              您的本地文档文件不会受到影响。可以尝试重新加载界面以恢复工作。
            </p>
            {this.state.errorMessage && (
              <pre className="inkmark-error-detail">{this.state.errorMessage}</pre>
            )}
            <div className="inkmark-error-actions">
              <button
                type="button"
                className="inkmark-btn-secondary"
                onClick={this.handleRecover}
              >
                尝试恢复
              </button>
              <button
                type="button"
                className="inkmark-btn-primary"
                onClick={this.handleReload}
              >
                <RefreshCw size={14} />
                <span>重新加载界面</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
