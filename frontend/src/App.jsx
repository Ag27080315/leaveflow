import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from './api.js';
import { LoginPage } from './components/LoginPage.jsx';
import { AppHeader } from './components/AppHeader.jsx';
import { EmployeeView } from './components/EmployeeView.jsx';

export default function App() {
  const [phase, setPhase] = useState('loading');
  const [user, setUser] = useState(null);
  const [bootError, setBootError] = useState(null);

  const bootstrap = useCallback(async () => {
    setPhase('loading');
    setBootError(null);
    try {
      const { user: current } = await api.me();
      setUser(current);
      setPhase('ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setUser(null);
        setPhase('ready');
      } else {
        setBootError(err.message);
        setPhase('offline');
      }
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const handleUnauthorized = useCallback(() => setUser(null), []);

  async function handleLogout() {
    try {
      await api.logout();
    } catch {
      // The user is signed out locally either way; the session cookie will expire server-side.
    }
    setUser(null);
  }

  if (phase === 'loading') {
    return (
      <div className="screen-message">
        <span className="spinner" aria-hidden="true" />
        Loading LeaveFlow…
      </div>
    );
  }

  if (phase === 'offline') {
    return (
      <div className="screen-message">
        <div className="screen-card">
          <h1>Can&rsquo;t reach the server</h1>
          <p>{bootError}</p>
          <button type="button" className="btn btn-primary" onClick={bootstrap}>
            Try again
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return <LoginPage onSignedIn={setUser} />;
  }

  return (
    <div className="app-shell">
      <AppHeader user={user} onLogout={handleLogout} />
      <main className="page">
        {user.role === 'manager' ? (
          <div className="card">
            <div className="card-body">
              <h1>Manager review queue</h1>
              <p>The review queue is added on the feature branch.</p>
            </div>
          </div>
        ) : (
          <EmployeeView user={user} onUnauthorized={handleUnauthorized} />
        )}
      </main>
      <footer className="site-footer">LeaveFlow demo · Grubbs Co. · synthetic data only</footer>
    </div>
  );
}
