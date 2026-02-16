import { decryptField, encryptField } from './crypto.js';

export const ENCRYPTED_MESSAGE_PLACEHOLDER = '[encrypted-message]';

export function normalizeMessageText(value) {
  return String(value ?? '').trim();
}

export function encryptMessageText(value) {
  const normalized = normalizeMessageText(value);
  if (!normalized) {
    return null;
  }
  return encryptField(normalized);
}

export function decryptMessageText(payload, fallbackText = '') {
  const decrypted = decryptField(payload);
  if (decrypted !== null && decrypted !== undefined && decrypted !== '') {
    return decrypted;
  }

  const fallback = normalizeMessageText(fallbackText);
  if (!fallback || fallback === ENCRYPTED_MESSAGE_PLACEHOLDER) {
    return '';
  }

  return fallback;
}
