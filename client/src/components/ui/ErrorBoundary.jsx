import { Component } from 'react';
import { AlertTriangle } from 'lucide-react';

// A crash inside one screen should not blank the whole app: navigation stays usable.
export default class ErrorBoundary extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error, info) { console.error('Screen crashed:', error, info?.componentStack); }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="mx-auto mt-16 max-w-md rounded-xl border border-slate-200 bg-white p-8 text-center shadow-sm">
        <span className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-amber-50 text-amber-600"><AlertTriangle size={24} /></span>
        <h2 className="text-lg font-semibold">This screen hit a problem</h2>
        <p className="mt-2 text-sm text-slate-500">Your data is safe. Reload the page, or pick another item from the menu.</p>
        {import.meta.env.DEV && <pre className="mt-4 overflow-x-auto rounded-lg bg-slate-50 p-3 text-left text-xs text-red-600">{String(this.state.error?.message ?? this.state.error)}</pre>}
        <button onClick={() => window.location.reload()} className="btn btn-primary mt-6">Reload</button>
      </div>
    );
  }
}
