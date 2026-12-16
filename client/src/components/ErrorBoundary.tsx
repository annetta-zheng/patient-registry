import { Component, type ReactNode } from "react";
import { ErrorState } from "./PageStates";

/**
 * Shows a message in place of a page that failed to render, instead of leaving
 * the whole app blank. A class, because React offers no hook for this. React
 * itself logs the error to the console.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, { hasFailed: boolean }> {
  override state = { hasFailed: false };

  static getDerivedStateFromError() {
    return { hasFailed: true };
  }

  override render() {
    if (!this.state.hasFailed) return this.props.children;
    return (
      <ErrorState
        title="This page could not be shown"
        message="Everything already saved is safe. Try again, or go back to the patient list."
        onRetry={() => this.setState({ hasFailed: false })}
      />
    );
  }
}
