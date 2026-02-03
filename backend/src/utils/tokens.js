import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import {
  ACCESS_TOKEN_TTL,
  IDLE_TIMEOUT_MINUTES,
  JWT_SECRET,
  REFRESH_TOKEN_DAYS,
} from '../config.js';

export function createAccessToken(userId, sessionId) {
  return jwt.sign({ sub: userId, sid: sessionId }, JWT_SECRET, {
    expiresIn: ACCESS_TOKEN_TTL,
  });
}

export function createRefreshToken() {
  return crypto.randomBytes(48).toString('hex');
}

export function createSessionId() {
  return crypto.randomBytes(32).toString('hex');
}

export function decodeAccessToken(token) {
  return jwt.verify(token, JWT_SECRET);
}

export function refreshExpirationDate(baseDate = new Date()) {
  const expires = new Date(baseDate);
  expires.setDate(expires.getDate() + REFRESH_TOKEN_DAYS);
  return expires;
}

export function idleExpirationDate(baseDate = new Date()) {
  const expires = new Date(baseDate);
  expires.setMinutes(expires.getMinutes() + IDLE_TIMEOUT_MINUTES);
  return expires;
}
