import crypto from 'crypto';
import express from 'express';
import Joi from 'joi';
import { IDENTITY_VERIFICATION_TTL_MINUTES } from '../config.js';
import { authenticate } from '../middleware/auth.js';
import IdentityVerification from '../models/IdentityVerification.js';
import User from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hashToken } from '../utils/crypto.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

const PROVIDERS = ['spid', 'cie', 'unitn'];

const startVerificationSchema = Joi.object({
  metadata: Joi.object().unknown(true),
});

const callbackSchema = Joi.object({
  token: Joi.string().trim().required(),
  correlationId: Joi.string().trim().required(),
  status: Joi.string().valid('verified', 'failed').required(),
  failureReason: Joi.string().trim().max(500),
});

function buildVerificationPayload(provider, userId) {
  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  const tokenId = tokenHash.slice(0, 12);
  const correlationId = crypto.randomUUID();
  const requestedAt = new Date();
  const expiresAt = new Date(
    requestedAt.getTime() + IDENTITY_VERIFICATION_TTL_MINUTES * 60 * 1000
  );

  return {
    rawToken,
    tokenHash,
    tokenId,
    correlationId,
    requestedAt,
    expiresAt,
    provider,
    userId,
  };
}

async function startVerification(req, res, provider) {
  if (!PROVIDERS.includes(provider)) {
    return res.status(404).json({ message: 'Provider non supportato' });
  }

  const payload = buildVerificationPayload(provider, req.user._id);

  const verification = await IdentityVerification.create({
    user: payload.userId,
    provider: payload.provider,
    status: 'pending',
    correlationId: payload.correlationId,
    requestTokenId: payload.tokenId,
    requestTokenHash: payload.tokenHash,
    requestedAt: payload.requestedAt,
    expiresAt: payload.expiresAt,
  });

  await User.updateOne(
    { _id: req.user._id },
    { identityStatus: 'pending', identityProvider: provider }
  );

  return res.status(201).json({
    verificationId: verification._id,
    provider,
    correlationId: payload.correlationId,
    token: payload.rawToken,
    expiresAt: payload.expiresAt,
    message: 'Token di verifica creato. Invia il token al provider selezionato.',
  });
}

async function handleCallback(req, res, provider) {
  if (!PROVIDERS.includes(provider)) {
    return res.status(404).json({ message: 'Provider non supportato' });
  }

  const { token, correlationId, status, failureReason } = req.body;
  const tokenHash = hashToken(token);
  const now = new Date();

  const verification = await IdentityVerification.findOne({
    provider,
    correlationId,
    requestTokenHash: tokenHash,
  });

  if (!verification) {
    return res.status(400).json({ message: 'Token o correlationId non validi' });
  }

  if (verification.status !== 'pending') {
    return res.status(409).json({ message: 'Token già utilizzato' });
  }

  if (verification.expiresAt < now) {
    verification.status = 'expired';
    verification.failedAt = now;
    verification.failureReason = 'expired';
    verification.callbackIp = req.ip;
    verification.callbackUserAgent = req.get('user-agent');
    await verification.save();
    return res.status(410).json({ message: 'Token scaduto' });
  }

  verification.callbackIp = req.ip;
  verification.callbackUserAgent = req.get('user-agent');

  const user = await User.findById(verification.user);

  if (!user) {
    verification.status = 'failed';
    verification.failedAt = now;
    verification.failureReason = 'user_not_found';
    await verification.save();
    return res.status(404).json({ message: 'Utente non trovato' });
  }

  if (status === 'verified') {
    verification.status = 'verified';
    verification.verifiedAt = now;
    await verification.save();

    user.identityStatus = 'verified';
    user.identityProvider = provider;
    user.identityVerifiedAt = now;
    await user.save();

    return res.json({
      message: 'Identità verificata con successo',
      identityStatus: user.identityStatus,
      identityProvider: user.identityProvider,
      identityVerifiedAt: user.identityVerifiedAt,
    });
  }

  verification.status = 'failed';
  verification.failedAt = now;
  verification.failureReason = failureReason || 'provider_rejected';
  await verification.save();

  if (user.identityStatus === 'pending') {
    user.identityStatus = 'unverified';
    await user.save();
  }

  return res.status(400).json({ message: 'Verifica identità fallita' });
}

router.post(
  '/verify/spid',
  authenticate,
  validate(startVerificationSchema),
  asyncHandler((req, res) => startVerification(req, res, 'spid'))
);

router.post(
  '/verify/cie',
  authenticate,
  validate(startVerificationSchema),
  asyncHandler((req, res) => startVerification(req, res, 'cie'))
);

router.post(
  '/verify/unitn',
  authenticate,
  validate(startVerificationSchema),
  asyncHandler((req, res) => startVerification(req, res, 'unitn'))
);

router.post(
  '/verify/spid/callback',
  validate(callbackSchema),
  asyncHandler((req, res) => handleCallback(req, res, 'spid'))
);

router.post(
  '/verify/cie/callback',
  validate(callbackSchema),
  asyncHandler((req, res) => handleCallback(req, res, 'cie'))
);

router.post(
  '/verify/unitn/callback',
  validate(callbackSchema),
  asyncHandler((req, res) => handleCallback(req, res, 'unitn'))
);

router.get(
  '/status',
  authenticate,
  asyncHandler(async (req, res) => {
    return res.json({
      identityStatus: req.user.identityStatus || 'unverified',
      identityProvider: req.user.identityProvider || null,
      identityVerifiedAt: req.user.identityVerifiedAt || null,
    });
  })
);

export default router;
