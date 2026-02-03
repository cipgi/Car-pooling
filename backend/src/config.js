import dotenv from 'dotenv';

dotenv.config();

export const MOCK_MODE = process.env.MOCK_MODE !== 'false';
export const MONGODB_URI = process.env.MONGODB_URI;

let secret = process.env.JWT_SECRET;

if (MOCK_MODE && !secret) {
  secret = 'mock-secret';
}

if (!MOCK_MODE && !secret) {
  throw new Error('Missing JWT_SECRET environment variable');
}

export const JWT_SECRET = secret;
export const PORT = process.env.PORT || 4000;
export const ACCESS_TOKEN_TTL = process.env.ACCESS_TOKEN_TTL || '15m';
export const REFRESH_TOKEN_DAYS = Number.parseInt(
  process.env.REFRESH_TOKEN_DAYS || '30',
  10
);
export const IDLE_TIMEOUT_MINUTES = Number.parseInt(
  process.env.IDLE_TIMEOUT_MINUTES || '60',
  10
);
export const EMAIL_VERIFICATION_TTL_HOURS = Number.parseInt(
  process.env.EMAIL_VERIFICATION_TTL_HOURS || '24',
  10
);
export const IDENTITY_VERIFICATION_TTL_MINUTES = Number.parseInt(
  process.env.IDENTITY_VERIFICATION_TTL_MINUTES || '20',
  10
);

export const OAUTH_GOOGLE_CLIENT_ID = process.env.OAUTH_GOOGLE_CLIENT_ID;
export const OAUTH_GOOGLE_CLIENT_SECRET = process.env.OAUTH_GOOGLE_CLIENT_SECRET;
export const OAUTH_UNITN_ISSUER = process.env.OAUTH_UNITN_ISSUER;
export const OAUTH_UNITN_CLIENT_ID = process.env.OAUTH_UNITN_CLIENT_ID;
export const OAUTH_UNITN_CLIENT_SECRET = process.env.OAUTH_UNITN_CLIENT_SECRET;
export const OAUTH_REDIRECT_URI = process.env.OAUTH_REDIRECT_URI;

if (!MOCK_MODE && !MONGODB_URI) {
  throw new Error('Missing MONGODB_URI environment variable');
}
