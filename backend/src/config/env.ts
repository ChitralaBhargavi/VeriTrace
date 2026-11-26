import dotenv from 'dotenv';

dotenv.config();

const portValue = Number(process.env['PORT'] ?? 5000);
const mongodbUri = process.env['MONGODB_URI'];
const jwtSecret = process.env['JWT_SECRET'];

if (!Number.isInteger(portValue) || portValue < 1 || portValue > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

if (!mongodbUri) {
  throw new Error('MONGODB_URI is required. Set it in backend/.env before starting the API.');
}

if (!jwtSecret || jwtSecret.length < 32) {
  throw new Error('JWT_SECRET is required and must be at least 32 characters long.');
}

export const config = {
  port: portValue,
  mongodbUri,
  jwtSecret,
  demoLoginEnabled:
    process.env['DEMO_LOGIN_ENABLED'] === 'true' && process.env['NODE_ENV'] !== 'production',
  publicAppUrl: (process.env['PUBLIC_APP_URL'] ?? 'http://localhost:4200').replace(/\/+$/, ''),
  email: {
    host: process.env['SMTP_HOST'],
    port: Number(process.env['SMTP_PORT'] ?? 587),
    secure: process.env['SMTP_SECURE'] === 'true',
    user: process.env['SMTP_USER'],
    password: process.env['SMTP_PASSWORD'],
    from: process.env['SMTP_FROM'] ?? 'VeriTrace <no-reply@example.com>',
  },
};
