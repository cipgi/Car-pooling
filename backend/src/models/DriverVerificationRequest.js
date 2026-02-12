import mongoose from 'mongoose';

const encryptedBinarySchema = new mongoose.Schema(
  {
    value: { type: Buffer, required: true },
    iv: { type: String, required: true },
    tag: { type: String, required: true },
    keyId: { type: String, required: true },
  },
  { _id: false }
);

const verificationDocumentSchema = new mongoose.Schema(
  {
    kind: {
      type: String,
      enum: ['license', 'rc_auto_coverage', 'insurance_or_revision'],
      required: true,
    },
    originalFileName: { type: String, required: true },
    mimeType: {
      type: String,
      enum: ['application/pdf', 'image/png', 'image/jpeg'],
      required: true,
    },
    sizeBytes: { type: Number, required: true },
    sha256: { type: String, required: true, index: true },
    encryptedBlob: { type: encryptedBinarySchema, required: true },
  },
  { _id: false }
);

const reviewSchema = new mongoose.Schema(
  {
    reviewerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    notes: { type: String, trim: true, maxlength: 1000 },
  },
  { _id: false }
);

const driverVerificationRequestSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['submitted', 'in_review', 'approved', 'rejected', 'denied'],
      default: 'submitted',
      index: true,
    },
    documents: {
      type: [verificationDocumentSchema],
      validate: {
        validator(value) {
          return Array.isArray(value) && value.length === 2;
        },
        message: 'Sono richiesti esattamente due documenti',
      },
      required: true,
    },
    submittedAt: { type: Date, default: Date.now, index: true },
    review: reviewSchema,
  },
  { timestamps: true }
);

driverVerificationRequestSchema.index({ user: 1, status: 1, createdAt: -1 });

const DriverVerificationRequest = mongoose.model(
  'DriverVerificationRequest',
  driverVerificationRequestSchema
);

export default DriverVerificationRequest;
