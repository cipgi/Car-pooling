import dotenv from 'dotenv';
import path from 'path';
import { fileURLToPath } from 'url';

const currentFilePath = fileURLToPath(import.meta.url);
const backendDirPath = path.resolve(path.dirname(currentFilePath), '..');

dotenv.config({ path: path.join(backendDirPath, '.env') });
dotenv.config({ path: path.join(backendDirPath, '.env.local'), override: true });

export const MOCK_MODE = process.env.MOCK_MODE === 'true';
export const MONGODB_URI = process.env.MONGODB_URI;
export const EMAIL_ENABLED = process.env.EMAIL_ENABLED === 'true';


const secret = process.env.JWT_SECRET;

if (!secret) {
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

export const OAUTH_GOOGLE_CLIENT_ID = process.env.OAUTH_GOOGLE_CLIENT_ID;
export const OAUTH_GOOGLE_CLIENT_SECRET = process.env.OAUTH_GOOGLE_CLIENT_SECRET;
export const OAUTH_UNITN_ISSUER = process.env.OAUTH_UNITN_ISSUER;
export const OAUTH_UNITN_CLIENT_ID = process.env.OAUTH_UNITN_CLIENT_ID;
export const OAUTH_UNITN_CLIENT_SECRET = process.env.OAUTH_UNITN_CLIENT_SECRET;
export const OAUTH_REDIRECT_URI = process.env.OAUTH_REDIRECT_URI;
export const GOOGLE_PLACES_API_KEY = process.env.GOOGLE_PLACES_API_KEY;

if (!MONGODB_URI) {
  throw new Error('Missing MONGODB_URI environment variable');
}
