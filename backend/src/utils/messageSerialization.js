import { decryptMessageText } from './messageCrypto.js';

const AUTOMATED_MESSAGE_TYPES = new Set([
  'system',
  'special_request_driver_decision',
  'special_request_passenger_decision',
  'additional_request_submitted',
  'additional_request_surcharge_proposed',
  'additional_request_passenger_decision',
  'additional_request_payment',
]);

export function isAutomatedMessageType(type) {
  return AUTOMATED_MESSAGE_TYPES.has(String(type || '').toLowerCase());
}

export function shouldUseBotSenderLabel(type, metadata = null) {
  void metadata;
  const normalizedType = String(type || '').toLowerCase();
  return isAutomatedMessageType(normalizedType);
}

export function sanitizeSenderLabel(value) {
  const label = String(value || '').trim();
  if (!label || label.includes('@') || label.toLowerCase() === 'utente') {
    return '';
  }
  return label;
}

export function buildSenderPayload(sender, type, metadata = null) {
  if (!sender) {
    return sender;
  }
  if (typeof sender !== 'object') {
    return sender;
  }

  const senderId = sender._id?.toString?.() || sender._id || sender.id || null;
  if (!senderId) {
    return sender;
  }

  const senderName = shouldUseBotSenderLabel(type, metadata)
    ? 'bot'
    : sanitizeSenderLabel(sender.name || sender.email) || 'Partecipante';

  return { _id: senderId, id: senderId, name: senderName };
}

export function serializeMessage(message) {
  const raw = message?.toObject ? message.toObject() : { ...message };
  raw.text = decryptMessageText(raw?.textEncrypted, raw?.text);
  delete raw.textEncrypted;

  const senderPayload = buildSenderPayload(
    message?.sender || raw?.sender,
    raw?.type,
    raw?.metadata || null
  );
  if (senderPayload) {
    raw.sender = senderPayload;
  }

  return raw;
}
