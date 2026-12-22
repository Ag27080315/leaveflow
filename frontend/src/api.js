export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

async function request(path, { method = 'GET', body } = {}) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'NETWORK', 'Cannot reach the server. Check that the app is running, then try again.');
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // Non-JSON response (for example a proxy error page) — fall through to the generic error below.
  }

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.error?.code ?? 'ERROR',
      data?.error?.message ?? 'Something went wrong. Please try again.'
    );
  }
  return data;
}

export const api = {
  me: () => request('/auth/me'),
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password } }),
  logout: () => request('/auth/logout', { method: 'POST' }),
  summary: () => request('/me/summary'),
  listRequests: () => request('/leave-requests'),
  createRequest: (payload) => request('/leave-requests', { method: 'POST', body: payload }),
  cancelRequest: (id) => request(`/leave-requests/${id}/cancel`, { method: 'POST' }),
  decideRequest: (id, decision, comment) =>
    request(`/leave-requests/${id}/decision`, { method: 'POST', body: { decision, comment } }),
  team: () => request('/team'),
};
