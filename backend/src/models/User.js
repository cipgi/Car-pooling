import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { decryptField, encryptField, hashPII } from '../utils/crypto.js';

const encryptedFieldSchema = new mongoose.Schema(
  {
    value: { type: String },
    iv: { type: String },
    tag: { type: String },
    keyId: { type: String },
  },
  { _id: false }
);

const gdprAuditSchema = new mongoose.Schema(
  {
    consents: {
      termsAcceptedAt: { type: Date },
      privacyAcceptedAt: { type: Date },
      ipAddress: { type: String },
      userAgent: { type: String },
    },
    dataExport: {
      requestedAt: { type: Date },
      fulfilledAt: { type: Date },
      requestId: { type: String },
    },
    deletion: {
      requestedAt: { type: Date },
      scheduledFor: { type: Date },
      processedAt: { type: Date },
      reason: { type: String },
    },
    lifecyclePolicy: {
      policyName: { type: String, default: 'standard' },
      retentionUntil: { type: Date },
      lastReviewedAt: { type: Date },
    },
  },
  { _id: false }
);

const rewardTierBonusesSchema = new mongoose.Schema(
  {
    bronzeClaimedAt: { type: Date },
    silverClaimedAt: { type: Date },
    goldClaimedAt: { type: Date },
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
    unitnIdEncrypted: encryptedFieldSchema,
    unitnIdHash: { type: String, unique: true, sparse: true, index: true },
    eduPersonPrincipalNameEncrypted: encryptedFieldSchema,
    eduPersonPrincipalNameHash: {
      type: String,
      unique: true,
      sparse: true,
      index: true,
    },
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
      enum: ['driver', 'passenger', 'admin'],
      default: 'passenger',
    },
    rewardBalance: {
      type: Number,
      default: 0,
      min: 0,
      index: true,
    },
    rewardLifetimePoints: {
      type: Number,
      default: 0,
      min: 0,
      index: true,
    },
    co2SavedKg: {
      type: Number,
      default: 0,
      min: 0,
      index: true,
    },
    bio: {
      type: String,
      trim: true,
      maxlength: 2000,
      default: '',
    },
    musicGenres: {
      type: [String],
      default: [],
    },
    talkativeness: {
      type: String,
      enum: ['Socievole', 'Tranquillo', ''],
      default: '',
    },
    petsAllowed: {
      type: Boolean,
      default: true,
    },
    studyPathType: {
      type: String,
      trim: true,
      maxlength: 80,
      default: '',
    },
    studyCourseName: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    rewardTierBonuses: rewardTierBonusesSchema,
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
    gdprAudit: gdprAuditSchema,
    driverRatingAvg: {
      type: Number,
      min: 1,
      max: 5,
      default: null,
    },
    driverRatingCount: {
      type: Number,
      min: 0,
      default: 0,
    },
    driverTrustScore: {
      type: Number,
      min: 0,
      max: 1,
      default: 0.65,
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (doc, ret) => {
        // Never expose encrypted payloads/hashes or password in API responses.
        delete ret.password;
        delete ret.nameEncrypted;
        delete ret.unitnIdEncrypted;
        delete ret.unitnIdHash;
        delete ret.eduPersonPrincipalNameEncrypted;
        delete ret.eduPersonPrincipalNameHash;
        delete ret.universityIdEncrypted;
        return ret;
      },
    },
    toObject: {
      virtuals: true,
      transform: (doc, ret) => {
        delete ret.password;
        delete ret.nameEncrypted;
        delete ret.unitnIdEncrypted;
        delete ret.unitnIdHash;
        delete ret.eduPersonPrincipalNameEncrypted;
        delete ret.eduPersonPrincipalNameHash;
        delete ret.universityIdEncrypted;
        return ret;
      },
    },
  }
);

userSchema.index({ provider: 1, providerId: 1 }, { unique: true, sparse: true });
userSchema.index({ unitnIdHash: 1 }, { unique: true, sparse: true });
userSchema.index({ eduPersonPrincipalNameHash: 1 }, { unique: true, sparse: true });

userSchema
  .virtual('name')
  .get(function getName() {
    return decryptField(this.nameEncrypted);
  })
  .set(function setName(value) {
    this.nameEncrypted = encryptField(value) || undefined;
  });

userSchema
  .virtual('unitnId')
  .get(function getUnitnId() {
    return decryptField(this.unitnIdEncrypted);
  })
  .set(function setUnitnId(value) {
    this.unitnIdEncrypted = encryptField(value) || undefined;
    this.unitnIdHash = hashPII(value) || undefined;
  });

userSchema
  .virtual('eduPersonPrincipalName')
  .get(function getEduPersonPrincipalName() {
    return decryptField(this.eduPersonPrincipalNameEncrypted);
  })
  .set(function setEduPersonPrincipalName(value) {
    this.eduPersonPrincipalNameEncrypted = encryptField(value) || undefined;
    this.eduPersonPrincipalNameHash = hashPII(value) || undefined;
  });

userSchema
  .virtual('universityId')
  .get(function getUniversityId() {
    return decryptField(this.universityIdEncrypted);
  })
  .set(function setUniversityId(value) {
    this.universityIdEncrypted = encryptField(value) || undefined;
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
  const gdprAudit = obj.gdprAudit || {};
  const consents = gdprAudit.consents || {};
  const dataExport = gdprAudit.dataExport || {};
  const deletion = gdprAudit.deletion || {};
  const lifecyclePolicy = gdprAudit.lifecyclePolicy || {};

  obj.verification = {
    emailVerifiedAt: obj.emailVerifiedAt || null,
    identityStatus: obj.identityStatus || 'unverified',
    identityProvider: obj.identityProvider || null,
    identityVerifiedAt: obj.identityVerifiedAt || null,
  };
  obj.gdpr = {
    termsAcceptedAt: consents.termsAcceptedAt || null,
    privacyAcceptedAt: consents.privacyAcceptedAt || null,
    dataExportRequestedAt: dataExport.requestedAt || null,
    dataExportedAt: dataExport.fulfilledAt || null,
    deletionRequestedAt: deletion.requestedAt || null,
    deletionScheduledFor: deletion.scheduledFor || null,
    deletionProcessedAt: deletion.processedAt || null,
    lifecyclePolicy: lifecyclePolicy.policyName || null,
    retentionUntil: lifecyclePolicy.retentionUntil || null,
    lastReviewedAt: lifecyclePolicy.lastReviewedAt || null,
  };
  delete obj.password;
  delete obj.verificationTokenHash;
  delete obj.verificationExpiresAt;
  delete obj.nameEncrypted;
  delete obj.unitnIdEncrypted;
  delete obj.unitnIdHash;
  delete obj.eduPersonPrincipalNameEncrypted;
  delete obj.eduPersonPrincipalNameHash;
  delete obj.universityIdEncrypted;
  delete obj.gdprAudit;
  return obj;
};

const User = mongoose.model('User', userSchema);

export default User;
