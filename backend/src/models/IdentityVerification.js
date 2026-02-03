import mongoose from 'mongoose';

const identityVerificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    provider: {
      type: String,
      enum: ['spid', 'cie', 'unitn'],
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['pending', 'verified', 'failed', 'expired'],
      default: 'pending',
      index: true,
    },
    correlationId: { type: String, required: true, index: true },
    requestTokenId: { type: String, required: true },
    requestTokenHash: { type: String, required: true, index: true },
    requestedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true, index: true },
    verifiedAt: { type: Date },
    failedAt: { type: Date },
    failureReason: { type: String },
    callbackIp: { type: String },
    callbackUserAgent: { type: String },
  },
  { timestamps: true }
);

identityVerificationSchema.index({ user: 1, provider: 1, createdAt: -1 });

const IdentityVerification = mongoose.model(
  'IdentityVerification',
  identityVerificationSchema
);

export default IdentityVerification;
