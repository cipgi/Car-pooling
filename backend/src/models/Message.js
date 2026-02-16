import mongoose from 'mongoose';
import {
  ENCRYPTED_MESSAGE_PLACEHOLDER,
  decryptMessageText,
  encryptMessageText,
  normalizeMessageText,
} from '../utils/messageCrypto.js';

const encryptedFieldSchema = new mongoose.Schema(
  {
    value: { type: String },
    iv: { type: String },
    tag: { type: String },
    keyId: { type: String },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    textEncrypted: encryptedFieldSchema,
    type: {
      type: String,
      enum: [
        'chat',
        'announcement',
        'system',
        'special_request_notification',
        'special_request_driver_decision',
        'special_request_passenger_decision',
        'additional_request_submitted',
        'additional_request_surcharge_proposed',
        'additional_request_passenger_decision',
        'additional_request_payment',
      ],
      default: 'chat',
      index: true,
    },
    readBy: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

messageSchema.index({ ride: 1, timestamp: 1 });
messageSchema.index({ booking: 1, type: 1, timestamp: 1 });
messageSchema.index({ sender: 1, timestamp: -1 });

messageSchema.pre('validate', function ensureSenderReadState(next) {
  if (!this.sender) {
    return next();
  }

  const senderId = this.sender.toString();
  const currentReadBy = Array.isArray(this.readBy) ? this.readBy : [];
  const alreadyRead = currentReadBy.some((entry) => String(entry) === senderId);
  if (!alreadyRead) {
    this.readBy = [...currentReadBy, this.sender];
  }

  return next();
});

messageSchema.pre('validate', function ensureEncryptedText(next) {
  const incomingText = normalizeMessageText(this.text);
  const hasEncryptedPayload = Boolean(this.textEncrypted?.value);
  const shouldEncryptIncomingText = incomingText && incomingText !== ENCRYPTED_MESSAGE_PLACEHOLDER;

  const plainText = shouldEncryptIncomingText
    ? incomingText
    : decryptMessageText(this.textEncrypted, incomingText);

  if (!plainText) {
    this.invalidate('text', 'Path `text` is required.');
    return next();
  }

  if (plainText.length > 2000) {
    this.invalidate('text', 'Path `text` exceeds maximum allowed length (2000).');
    return next();
  }

  if (shouldEncryptIncomingText || !hasEncryptedPayload) {
    const encryptedPayload = encryptMessageText(plainText);
    if (!encryptedPayload) {
      this.invalidate('text', 'Path `text` is required.');
      return next();
    }
    this.textEncrypted = encryptedPayload;
  }

  this.text = ENCRYPTED_MESSAGE_PLACEHOLDER;
  return next();
});

const Message = mongoose.model('Message', messageSchema);

export default Message;
