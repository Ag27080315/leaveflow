import { useState } from 'react';
import { api, ApiError } from '../api.js';

const DEMO_ACCOUNTS = [
  { name: 'Agylen', role: 'Employee', email: 'agylen@grubbs.test' },
  { name: 'Nizam', role: 'Employee', email: 'nizam@grubbs.test' },
  { name: 'Maeva', role: 'Manager', email: 'maeva@grubbs.test' },
];
const DEMO_PASSWORD = 'DemoPass123!';

export function LoginPage({ onSignedIn }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your email and password.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const { user } = await api.login(email, password);
      onSignedIn(user);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
      setSubmitting(false);
    }
  }

  function fillDemo(account) {
    setEmail(account.email);
    setPassword(DEMO_PASSWORD);
    setError(null);
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <section className="login-hero" aria-label="About LeaveFlow">
          <div className="brand brand-on-dark">
            <img src="/logo.svg" alt="" width="44" height="44" />
            <div>
              <div className="brand-name">LeaveFlow</div>
              <div className="brand-sub">Grubbs Co. leave management</div>
            </div>
          </div>
          <div className="login-hero-body">
            <h1>Time off, without the back-and-forth.</h1>
            <p>
              Request leave, get a clear decision and find the answer later — for employees and managers in one
              place.
            </p>
          </div>
          <ul className="login-points">
            <li>Request annual, sick or unpaid leave in seconds</li>
            <li>Managers approve or reject with a written note</li>
            <li>Every decision saved and easy to revisit</li>
          </ul>
        </section>

        <section className="login-panel">
          <h2>Sign in</h2>
          <p className="login-sub">Use your work email and password.</p>
          <form onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="login-email">Email</label>
              <input
                id="login-email"
                className="input"
                type="email"
                autoComplete="username"
                placeholder="name@grubbs.test"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="login-password">Password</label>
              <input
                id="login-password"
                className="input"
                type="password"
                autoComplete="current-password"
                placeholder="Your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </div>
            {error && (
              <div className="banner banner-error" role="alert">
                {error}
              </div>
            )}
            <button className="btn btn-primary btn-block" type="submit" disabled={submitting}>
              {submitting ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="demo-box">
            <div className="demo-title">Demo accounts (synthetic data)</div>
            <p className="demo-hint">
              Pick an account to fill the form, then press Sign in. Shared password:{' '}
              <code>{DEMO_PASSWORD}</code>
            </p>
            <div className="demo-accounts">
              {DEMO_ACCOUNTS.map((account) => (
                <button
                  key={account.email}
                  type="button"
                  className="demo-account"
                  onClick={() => fillDemo(account)}
                >
                  <span>{account.name}</span>
                  <span className={`role-chip ${account.role === 'Manager' ? 'role-manager' : 'role-employee'}`}>
                    {account.role}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
