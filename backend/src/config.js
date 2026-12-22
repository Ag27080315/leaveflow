const SEED_PASSWORD_FALLBACK = 'DemoPass123!';

export const config = {
  port: Number(process.env.PORT || 4000),
  databaseUrl:
    process.env.DATABASE_URL || 'postgres://leaveflow:leaveflow_dev_password@localhost:5432/leaveflow',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:3000',
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 24),
  cookieName: 'lm_session',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  seedPassword: process.env.SEED_PASSWORD || SEED_PASSWORD_FALLBACK,
};
