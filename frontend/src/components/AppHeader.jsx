import { initials } from '../dates.js';

export function AppHeader({ user, onLogout }) {
  return (
    <>
      <div className="top-accent" aria-hidden="true" />
      <header className="app-header">
        <div className="app-header-inner">
          <div className="brand">
            <img src="/logo.svg" alt="" width="40" height="40" />
            <div>
              <div className="brand-name">LeaveFlow</div>
              <div className="brand-sub">Grubbs Co. · leave management</div>
            </div>
          </div>
          <div className="header-right">
            <div className="user-chip">
              <span className="avatar" aria-hidden="true">
                {initials(user.name)}
              </span>
              <span className="user-meta">
                <span className="user-name">{user.name}</span>
                <span className={`role-chip ${user.role === 'manager' ? 'role-manager' : 'role-employee'}`}>
                  {user.role === 'manager' ? 'Manager' : 'Employee'}
                </span>
              </span>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout}>
              Sign out
            </button>
          </div>
        </div>
      </header>
    </>
  );
}
