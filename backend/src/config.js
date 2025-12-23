import dotenv from 'dotenv';

dotenv.config();

export const MOCK_MODE = process.env.MOCK_MODE !== 'false';
export const MONGODB_URI = process.env.MONGODB_URI;
export const JWT_SECRET = process.env.JWT_SECRET || 'mock-secret';
export const PORT = process.env.PORT || 4000;

if (!MOCK_MODE) {
  if (!MONGODB_URI) {
    throw new Error('Missing MONGODB_URI environment variable');
  }

  if (!JWT_SECRET) {
    throw new Error('Missing JWT_SECRET environment variable');
  }
}
