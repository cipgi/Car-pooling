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

if (!MOCK_MODE && !MONGODB_URI) {
  throw new Error('Missing MONGODB_URI environment variable');
}
