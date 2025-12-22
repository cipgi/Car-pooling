import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';

const ACCESS_TOKEN_TTL = '15m';
const REFRESH_TOKEN_DAYS = 30;

export function createAccessToken(userId) {
  return jwt.sign({ sub: userId }, JWT_SECRET, { expiresIn: ACCESS_TOKEN_TTL });
}

export function createRefreshToken() {
  return crypto.randomBytes(48).toString('hex');
}

export function decodeAccessToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function refreshExpirationDate() {
  const expires = new Date();
  expires.setDate(expires.getDate() + REFRESH_TOKEN_DAYS);
  return expires;
}
