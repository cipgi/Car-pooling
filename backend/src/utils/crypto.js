import crypto from 'crypto';
import { MOCK_MODE } from '../config.js';

let cachedKeyStore = null;

function parseKeyEntry(entry) {
  const [keyId, keyValue] = entry.split(':');
  if (!keyId || !keyValue) {
    return null;
  }
  return { keyId, keyValue };
}

function buildKeyStore() {
  if (cachedKeyStore) {
    return cachedKeyStore;
  }

  const primaryKey = process.env.PII_ENCRYPTION_KEY;
  const primaryKeyId = process.env.PII_ENCRYPTION_KEY_ID || 'primary';
  const keyStore = new Map();

  if (!primaryKey) {
    if (MOCK_MODE) {
      const generatedKey = crypto.randomBytes(32);
      keyStore.set(primaryKeyId, generatedKey);
      cachedKeyStore = { primaryKeyId, keys: keyStore };
      console.warn(
        'PII_ENCRYPTION_KEY mancante: generata chiave temporanea per la modalità mock.'
      );
      return cachedKeyStore;
    }
    throw new Error('Missing PII_ENCRYPTION_KEY environment variable');
  }

  const primaryBuffer = Buffer.from(primaryKey, 'base64');
  if (primaryBuffer.length !== 32) {
    throw new Error('PII_ENCRYPTION_KEY must be a 32-byte base64 value');
  }
  keyStore.set(primaryKeyId, primaryBuffer);

  const previousKeys = process.env.PII_ENCRYPTION_PREVIOUS_KEYS;
  if (previousKeys) {
    previousKeys.split(',').forEach((entry) => {
      const parsed = parseKeyEntry(entry.trim());
      if (!parsed) {
        return;
      }
      const buffer = Buffer.from(parsed.keyValue, 'base64');
      if (buffer.length !== 32) {
        throw new Error(
          `PII_ENCRYPTION_PREVIOUS_KEYS entry ${parsed.keyId} must be 32-byte base64`
        );
      }
      keyStore.set(parsed.keyId, buffer);
    });
  }

  cachedKeyStore = { primaryKeyId, keys: keyStore };
  return cachedKeyStore;
}

export function encryptField(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  const { primaryKeyId, keys } = buildKeyStore();
  const key = keys.get(primaryKeyId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    keyId: primaryKeyId,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    value: encrypted.toString('base64'),
  };
}

export function encryptBinary(value) {
  if (!Buffer.isBuffer(value) || value.length === 0) {
    return null;
  }

  const { primaryKeyId, keys } = buildKeyStore();
  const key = keys.get(primaryKeyId);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value), cipher.final()]);
  const tag = cipher.getAuthTag();

  return {
    keyId: primaryKeyId,
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    value: encrypted,
  };
}

export function decryptField(payload) {
  if (!payload || !payload.value) {
    return null;
  }

  const { keys } = buildKeyStore();
  const key = keys.get(payload.keyId);

  if (!key) {
    console.warn(`Chiave di cifratura mancante per keyId ${payload.keyId}`);
    return null;
  }

  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const encryptedValue = Buffer.from(payload.value, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(encryptedValue), decipher.final()]);
  return decrypted.toString('utf8');
}

export function decryptBinary(payload) {
  if (!payload || !payload.value) {
    return null;
  }

  const { keys } = buildKeyStore();
  const key = keys.get(payload.keyId);

  if (!key) {
    console.warn(`Chiave di cifratura mancante per keyId ${payload.keyId}`);
    return null;
  }

  const iv = Buffer.from(payload.iv, 'base64');
  const tag = Buffer.from(payload.tag, 'base64');
  const encryptedValue = Buffer.isBuffer(payload.value)
    ? payload.value
    : Buffer.from(payload.value, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encryptedValue), decipher.final()]);
}

export function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function hashPII(value) {
  if (value === undefined || value === null || value === '') {
    return null;
  }

  return crypto
    .createHash('sha256')
    .update(String(value).trim().toLowerCase())
    .digest('hex');
}
