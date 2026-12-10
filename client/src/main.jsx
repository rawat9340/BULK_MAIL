import React from 'react';
import ReactDOM from 'react-dom/client';
import { PublicClientApplication } from '@azure/msal-browser';
import { broadcastResponseToMainFrame } from '@azure/msal-browser/redirect-bridge';
import { MsalProvider } from '@azure/msal-react';
import { Toaster } from 'react-hot-toast';
import { msalConfig } from './authConfig';
import App from './App';
import './index.css';

const isAuthCallback = typeof window !== 'undefined' && (
  window.location.hash.includes('code=') ||
  window.location.search.includes('code=') ||
  window.location.hash.includes('error=') ||
  window.location.search.includes('error=')
);

const isPopupWindow = typeof window !== 'undefined' && (
  (window.opener && window.opener !== window) ||
  window.name?.includes('msal') ||
  window.name?.includes('Popup')
);

if (isAuthCallback && isPopupWindow) {
  broadcastResponseToMainFrame()
    .then(() => {
      try { window.close(); } catch {}
    })
    .catch((err) => {
      console.warn('[MSAL Popup Bridge] Relay notice:', err);
      try { window.close(); } catch {}
    });
} else if (typeof window !== 'undefined' && window !== window.parent) {
  // Prevent MSAL hidden iframes (used for silent token renewal) from loading the entire React UI
  const msalInstance = new PublicClientApplication(msalConfig);
  msalInstance.initialize().then(() => msalInstance.handleRedirectPromise()).catch(() => {});
} else {

  runApp();
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-4">
          <div className="glass-card p-8 max-w-md w-full shadow-card-lg text-center border border-[#F0E5DC]">
            <div className="w-12 h-12 rounded-full bg-[#FDF4F0] text-[#B7410E] border border-[#F7C4B2] flex items-center justify-center mx-auto mb-4">
              <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z" />
              </svg>
            </div>
            <h2 className="text-lg font-bold text-[#2D1E16] mb-2">Something went wrong</h2>
            <p className="text-xs text-[#B7410E] bg-[#FDF4F0] border border-[#F7C4B2] p-3 rounded-lg mb-4 text-left font-mono break-all">
              {this.state.error?.message || String(this.state.error)}
            </p>
            <button
              onClick={() => {
                sessionStorage.clear();
                localStorage.clear();
                window.location.href = window.location.origin;
              }}
              className="btn-primary w-full justify-center"
            >
              Reset Session & Reload
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

async function runApp() {
  const msalInstance = new PublicClientApplication(msalConfig);

  try {
    await msalInstance.initialize();
    const response = await msalInstance.handleRedirectPromise();
    if (response?.account) {
      msalInstance.setActiveAccount(response.account);
    } else {
      const accounts = msalInstance.getAllAccounts();
      if (accounts.length > 0) {
        msalInstance.setActiveAccount(accounts[0]);
      }
    }
  } catch (err) {
    console.warn('MSAL initialization warning:', err);
    if (err?.errorCode === 'interaction_in_progress') {
      sessionStorage.clear();
    }
  }

  const rootElement = document.getElementById('root');
  if (!rootElement) return;

  ReactDOM.createRoot(rootElement).render(
    <React.StrictMode>
      <ErrorBoundary>
        <MsalProvider instance={msalInstance}>
          <App />
          <Toaster
            position="top-right"
            toastOptions={{
              style: {
                background: '#ffffff',
                color: '#2D1E16',
                border: '1px solid #EAD9CF',
                borderRadius: '14px',
                fontSize: '13px',
                fontWeight: '500',
                boxShadow: '0 8px 30px rgba(190, 81, 3, 0.12)',
              },
              success: { iconTheme: { primary: '#069494', secondary: '#ffffff' } },
              error:   { iconTheme: { primary: '#B7410E', secondary: '#ffffff' } },
            }}
          />
        </MsalProvider>
      </ErrorBoundary>
    </React.StrictMode>
  );
}
