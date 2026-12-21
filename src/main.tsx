import { Component, type ErrorInfo, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

interface ErrorBoundaryState {
  error: Error | null;
}

class RootErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('[app] Uncaught UI error:', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div
          role="alert"
          style={{
            minHeight: '100vh',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: '#b8c2c8',
            color: '#1e2428',
            fontFamily: '"Manrope", system-ui, sans-serif',
            padding: '24px',
          }}
        >
          <div
            style={{
              maxWidth: '480px',
              width: '100%',
              backgroundColor: '#141719',
              color: '#f0f3f5',
              borderRadius: '3px',
              border: '1px solid rgba(220,228,232,0.2)',
              padding: '20px 24px',
            }}
          >
            <h1 style={{ margin: 0, fontSize: '16px', fontWeight: 600 }}>Unable to render 3D world</h1>
            <p style={{ margin: '10px 0 16px', fontSize: '12px', lineHeight: 1.55, color: '#cbd5dc' }}>
              {this.state.error.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              style={{
                backgroundColor: '#2a2318',
                color: '#f5e6c8',
                border: '1px solid rgba(194,160,107,0.65)',
                borderRadius: '2px',
                padding: '8px 14px',
                fontSize: '12px',
                cursor: 'pointer',
              }}
            >
              Reload page
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <RootErrorBoundary>
    <App />
  </RootErrorBoundary>,
);
