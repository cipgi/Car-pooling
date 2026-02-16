export function sanitizeFileName(value, fallback = 'file') {
  if (!value) {
    return fallback;
  }
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '_');
}

export function parseBase64Payload(rawValue) {
  if (typeof rawValue !== 'string') {
    return null;
  }

  const trimmed = rawValue.trim();
  if (!trimmed) {
    return null;
  }

  const payload = trimmed.startsWith('data:')
    ? trimmed.slice(trimmed.indexOf(',') + 1)
    : trimmed;
  const normalized = payload.replace(/\s+/g, '');

  if (!normalized || normalized.length % 4 === 1) {
    return null;
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(normalized)) {
    return null;
  }

  try {
    const decoded = Buffer.from(normalized, 'base64');
    return decoded.length ? decoded : null;
  } catch (_error) {
    return null;
  }
}

export function hasPdfSignature(buffer) {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString('utf8') === '%PDF-';
}

export function hasPngSignature(buffer) {
  if (buffer.length < 8) {
    return false;
  }
  const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return expected.every((value, index) => buffer[index] === value);
}

export function hasJpegSignature(buffer) {
  return (
    buffer.length >= 3
    && buffer[0] === 0xff
    && buffer[1] === 0xd8
    && buffer[2] === 0xff
  );
}

const MIME_SIGNATURE_MATCHERS = {
  'application/pdf': hasPdfSignature,
  'image/png': hasPngSignature,
  'image/jpeg': hasJpegSignature,
};

export function matchesMimeSignature(mimeType, buffer) {
  const matcher = MIME_SIGNATURE_MATCHERS[String(mimeType || '').toLowerCase()];
  return matcher ? matcher(buffer) : false;
}
