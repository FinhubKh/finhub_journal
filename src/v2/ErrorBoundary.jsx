import { Component } from 'react';
import { Link } from 'react-router-dom';
import GlassCard from './ui/GlassCard';
import { Button } from './ui/Button';

/**
 * Catches a crashing v2 page so the shell keeps working.
 * Remount it per route (key={pathname}) so navigating away clears the error.
 * `classicTarget` ({ to, state }) powers the "Open in classic" escape hatch.
 * Pass `fallback` (even null) to render that instead of the error card, for a side card
 * whose failure must not replace the page around it.
 */
export default class V2ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('[v2] page crashed', error, info?.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;
    if ('fallback' in this.props) return this.props.fallback;
    const { classicTarget } = this.props;
    return (
      <GlassCard className="v2-error" role="alert">
        <h2>Something went wrong on this page</h2>
        <p>The rest of the app still works. Reload to try again, or open this page in the classic design.</p>
        <div className="v2-error__actions">
          <Button variant="primary" onClick={() => window.location.reload()}>Reload</Button>
          {classicTarget ? (
            <Link className="v2-btn v2-btn--ghost" to={classicTarget.to} state={classicTarget.state}>
              Open in classic
            </Link>
          ) : null}
        </div>
      </GlassCard>
    );
  }
}
