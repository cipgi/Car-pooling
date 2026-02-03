import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { decryptField, encryptField } from '../utils/crypto.js';

const encryptedFieldSchema = new mongoose.Schema(
  {
    value: { type: String },
    iv: { type: String },
    tag: { type: String },
    keyId: { type: String },
  },
  { _id: false }
);

const userSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
    },
    nameEncrypted: encryptedFieldSchema,
    provider: {
      type: String,
      enum: ['local', 'google', 'unitn'],
      default: 'local',
    },
    providerId: {
      type: String,
      trim: true,
    },
    universityIdEncrypted: encryptedFieldSchema,
    role: {
      type: String,
      enum: ['driver', 'passenger'],
      default: 'passenger',
    },
    emailVerifiedAt: {
      type: Date,
    },
    identityStatus: {
      type: String,
      enum: ['unverified', 'pending', 'verified'],
      default: 'unverified',
    },
    identityProvider: {
      type: String,
      enum: ['spid', 'cie', 'unitn'],
    },
    identityVerifiedAt: {
      type: Date,
    },
    verificationTokenHash: {
      type: String,
      index: true,
    },
    verificationExpiresAt: {
      type: Date,
    },
    gdprConsent: {
      termsAcceptedAt: { type: Date },
      privacyAcceptedAt: { type: Date },
      ipAddress: { type: String },
      userAgent: { type: String },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

userSchema.index({ provider: 1, providerId: 1 }, { unique: true, sparse: true });

userSchema
  .virtual('name')
  .get(function getName() {
    return decryptField(this.nameEncrypted);
  })
  .set(function setName(value) {
    this.nameEncrypted = encryptField(value);
  });

userSchema
  .virtual('universityId')
  .get(function getUniversityId() {
    return decryptField(this.universityIdEncrypted);
  })
  .set(function setUniversityId(value) {
    this.universityIdEncrypted = encryptField(value);
  });

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) {
    return next();
  }

  const salt = await bcrypt.genSalt(10);
  this.password = await bcrypt.hash(this.password, salt);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toJSON = function toJSON() {
  const obj = this.toObject({ virtuals: true });
  delete obj.password;
  delete obj.verificationTokenHash;
  delete obj.verificationExpiresAt;
  delete obj.nameEncrypted;
  delete obj.universityIdEncrypted;
  return obj;
};

const User = mongoose.model('User', userSchema);

export default User;
