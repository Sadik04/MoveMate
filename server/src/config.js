require('dotenv').config();

const env = process.env;

const config = {
  port: Number(env.PORT) || 5000,
  databaseUrl: env.DATABASE_URL || 'postgresql://postgres:postgres@localhost:5432/movemate',
  databaseSsl: String(env.DATABASE_SSL).toLowerCase() === 'true',
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtExpiresIn: env.JWT_EXPIRES_IN || '1d',
  corsOrigins: (env.CORS_ORIGINS || 'http://localhost:5173,http://localhost:8081')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  isProduction: env.NODE_ENV === 'production',
};

if (config.isProduction && (!env.JWT_SECRET || env.JWT_SECRET.startsWith('change-me'))) {
  throw new Error('JWT_SECRET must be set to a strong value in production.');
}

module.exports = config;
