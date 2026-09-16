import { Component } from 'react';

/**
 * Without one of these, a single render error unmounts the ENTIRE tree — React
 * has done that since 16 — and the page goes black with the reason only in the
 * console. This keeps the rest of the app alive and shows what broke.
 *
 * Must be a class: there is still no hook equivalent of componentDidCatch.
 */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[ui] render error', error, info.componentStack);
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return (
      <div className="crash">
        <h2 className="crash__title">{this.props.label ?? 'Something broke'}</h2>
        <p className="crash__message">{error.message}</p>
        <pre className="crash__stack">{error.stack?.split('\n').slice(0, 6).join('\n')}</pre>
        <button type="button" className="btn" onClick={this.reset}>Try again</button>
      </div>
    );
  }
}
