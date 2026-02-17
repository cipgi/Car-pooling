import crypto from 'crypto';
import { spawn } from 'child_process';
import express from 'express';
import fs from 'fs/promises';
import Joi from 'joi';
import jwt from 'jsonwebtoken';
import os from 'os';
import path from 'path';
import {
  OAUTH_GOOGLE_CLIENT_ID,
  OAUTH_GOOGLE_CLIENT_SECRET,
  OAUTH_REDIRECT_URI,
  OAUTH_UNITN_CLIENT_ID,
  OAUTH_UNITN_CLIENT_SECRET,
  OAUTH_UNITN_ISSUER,
  JWT_SECRET,
} from '../config.js';
import Session from '../models/Session.js';
import User from '../models/User.js';
import RewardTransaction from '../models/RewardTransaction.js';
import Booking from '../models/Booking.js';
import DriverVerificationRequest from '../models/DriverVerificationRequest.js';
import Message from '../models/Message.js';
import Report from '../models/Report.js';
import RequestedTrip from '../models/RequestedTrip.js';
import Review from '../models/Review.js';
import Ride from '../models/Ride.js';
import { authenticate } from '../middleware/auth.js';
import {
  createAccessToken,
  createRefreshToken,
  createSessionId,
  idleExpirationDate,
  refreshExpirationDate,
} from '../utils/tokens.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { encryptBinary } from '../utils/crypto.js';
import { decryptMessageText } from '../utils/messageCrypto.js';
import {
  matchesMimeSignature,
  parseBase64Payload,
  sanitizeFileName,
} from '../utils/binaryPayload.js';
import {
  sendProfileThanksEmail,
  sendWelcomeEmail,
} from '../services/notifications.js';
import { sendEmail } from '../utils/email.js';

const router = express.Router();
const MAX_DRIVER_DOC_BYTES = 5 * 1024 * 1024;
const ALLOWED_DRIVER_DOC_MIME_TYPES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
]);
const DRIVER_VERIFICATION_ACTIVE_STATUSES = ['submitted', 'in_review'];
const UNITN_EMAIL_ROOT_DOMAIN = 'unitn.it';
const profileSettingsSchema = Joi.object({
  bio: Joi.string().trim().allow('').max(800).default(''),
  musicGenres: Joi.array().items(Joi.string().trim().min(1).max(60)).max(20).default([]),
  talkativeness: Joi.string().valid('Tranquillo', 'Socievole').default('Tranquillo'),
  petsAllowed: Joi.boolean().default(false),
  studyPathType: Joi.string().trim().allow('').max(80).default(''),
  studyCourseName: Joi.string().trim().allow('').max(180).default(''),
});

function normalizeDriverVerificationStatus(status) {
  if (status === 'denied') {
    return 'rejected';
  }
  return status;
}

function serializeDriverVerificationRequest(request) {
  if (!request) {
    return null;
  }

  return {
    id: request._id.toString(),
    status: normalizeDriverVerificationStatus(request.status),
    submittedAt: request.submittedAt || request.createdAt || null,
    reviewedAt: request.review?.reviewedAt || null,
    reviewNotes: request.review?.notes || '',
  };
}

function normalizeProfileSettings(rawValue = {}) {
  const { value, error } = profileSettingsSchema.validate(rawValue, {
    abortEarly: false,
    stripUnknown: true,
  });

  if (error) {
    const details = error.details?.map((item) => item.message).join(', ');
    const validationError = new Error(details || 'Profile settings non validi');
    validationError.statusCode = 400;
    throw validationError;
  }

  return value;
}

function resolveDriverVerificationOperatorEmail() {
  const configuredEmail = process.env.DRIVER_VERIFICATION_OPERATOR_EMAIL;
  if (configuredEmail && configuredEmail.trim()) {
    return configuredEmail.trim();
  }
  return 'trentingo.unitn@gmail.com';
}

function isUnitnEmail(email) {
  if (!email || typeof email !== 'string') {
    return false;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const atIndex = normalizedEmail.lastIndexOf('@');
  if (atIndex < 0) {
    return false;
  }

  const domain = normalizedEmail.slice(atIndex + 1);
  return domain === UNITN_EMAIL_ROOT_DOMAIN || domain.endsWith(`.${UNITN_EMAIL_ROOT_DOMAIN}`);
}

function escapeCsvValue(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const text = String(value);
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

function buildCsv(rows, headers) {
  const headerRow = headers.map(escapeCsvValue).join(',');
  const bodyRows = rows.map((row) => headers.map((key) => escapeCsvValue(row[key])).join(','));
  return [headerRow, ...bodyRows].join('\n');
}

function serializeExportMessage(message) {
  const raw = message?.toObject ? message.toObject() : { ...message };
  raw.text = decryptMessageText(raw?.textEncrypted, raw?.text);
  delete raw.textEncrypted;
  return raw;
}

function buildAnonymizedIdentity(userId) {
  const id = userId?.toString?.() || String(userId);
  return {
    email: `anon+${id}@deleted.trentingo.local`,
    name: 'Utente anonimo',
    providerId: `deleted-${id}`,
  };
}

async function anonymizeUserAccount(user, { reason = 'user_request' } = {}) {
  const userId = user?._id;
  if (!userId) {
    throw new Error('Utente non valido');
  }

  const now = new Date();
  const anonymized = buildAnonymizedIdentity(userId);
  const profileSettings = user.profileSettings?.toObject?.() ?? user.profileSettings ?? {};
  const gdprAudit = user.gdprAudit?.toObject?.() ?? user.gdprAudit ?? {};
  const deletion = gdprAudit.deletion || {};

  user.email = anonymized.email;
  user.name = anonymized.name;
  user.password = crypto.randomBytes(32).toString('hex');
  user.provider = 'local';
  user.providerId = anonymized.providerId;
  user.emailVerifiedAt = null;
  user.identityStatus = 'unverified';
  user.identityProvider = undefined;
  user.identityVerifiedAt = null;
  user.unitnId = null;
  user.eduPersonPrincipalName = null;
  user.universityId = null;
  user.verificationTokenHash = undefined;
  user.verificationExpiresAt = undefined;
  user.profileSettings = {
    ...profileSettings,
    bio: '',
    musicGenres: [],
    talkativeness: 'Tranquillo',
    petsAllowed: false,
    studyPathType: '',
    studyCourseName: '',
  };
  user.rewardBalance = 0;
  user.rewardLifetimePoints = 0;
  user.driverRatingAvg = null;
  user.driverRatingCount = 0;
  user.driverTrustScore = 0.65;
  user.gdprAudit = {
    ...gdprAudit,
    deletion: {
      ...deletion,
      requestedAt: deletion.requestedAt || now,
      processedAt: now,
      reason,
    },
  };

  try {
    await user.save();
  } catch (error) {
    // Legacy/partially migrated indexes can still trigger duplicate keys here.
    if (error?.code !== 11000) {
      throw error;
    }

    const nonce = crypto.randomBytes(4).toString('hex');
    const id = userId.toString();
    user.email = `anon+${id}.${Date.now()}.${nonce}@deleted.trentingo.local`;
    user.providerId = `deleted-${id}-${Date.now()}-${nonce}`;
    await user.save();
  }
  const anonymizedIdentity = {
    email: user.email,
    name: user.name,
  };

  const [sessionResult, rewardResult, reportResult, rideResult] = await Promise.allSettled([
    Session.deleteMany({ user: userId }),
    RewardTransaction.updateMany(
      { user: userId },
      { $set: { userEmail: anonymizedIdentity.email, userName: anonymizedIdentity.name } }
    ),
    Report.updateMany(
      { senderId: userId },
      { $set: { senderName: anonymizedIdentity.name, senderEmail: anonymizedIdentity.email } }
    ),
    Ride.updateMany({ driverId: userId }, { $set: { driver: anonymizedIdentity.name } }),
  ]);

  if (sessionResult.status === 'rejected') {
    throw sessionResult.reason;
  }

  if (rewardResult.status === 'rejected') {
    console.error('Aggiornamento RewardTransaction fallito durante anonimizzazione account', {
      userId: userId.toString(),
      error: rewardResult.reason?.message || rewardResult.reason,
    });
  }

  if (reportResult.status === 'rejected') {
    console.error('Aggiornamento Report fallito durante anonimizzazione account', {
      userId: userId.toString(),
      error: reportResult.reason?.message || reportResult.reason,
    });
  }

  if (rideResult.status === 'rejected') {
    console.error('Aggiornamento Ride fallito durante anonimizzazione account', {
      userId: userId.toString(),
      error: rideResult.reason?.message || rideResult.reason,
    });
  }

  return anonymizedIdentity;
}

function formatIso(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toISOString();
}

function formatBool(value) {
  if (value === true) return 'true';
  if (value === false) return 'false';
  return '';
}

function formatArray(value) {
  if (!Array.isArray(value) || value.length === 0) return '';
  return value.map((item) => String(item)).join(';');
}

async function streamZipFromDirectory(res, directoryPath, filename) {
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);

  const zipProcess = spawn('zip', ['-q', '-r', '-', '.'], {
    cwd: directoryPath,
  });

  let stderr = '';
  zipProcess.stderr.on('data', (chunk) => {
    stderr += chunk.toString();
  });

  zipProcess.on('error', (error) => {
    if (!res.headersSent) {
      res.status(500).json({ message: error.message || 'Impossibile creare lo ZIP' });
      return;
    }
    res.end();
  });

  zipProcess.stdout.pipe(res);

  return new Promise((resolve) => {
    zipProcess.on('close', (code) => {
      if (code !== 0) {
        // At this point headers/body might already be streaming; just terminate.
        console.warn(`ZIP export failed with code ${code}: ${stderr}`);
      }
      resolve();
    });
  });
}

function buildDriverDocument(rawDocument, kind, label) {
  const originalFileName = String(rawDocument?.originalFileName || '').trim();
  const mimeType = String(rawDocument?.mimeType || '')
    .trim()
    .toLowerCase();
  const declaredSize = Number(rawDocument?.sizeBytes);
  const rawBase64 = rawDocument?.base64Data;

  if (!originalFileName || !mimeType || !rawBase64 || !Number.isFinite(declaredSize)) {
    throw new Error(`Documento ${label}: dati mancanti o non validi`);
  }
  if (!ALLOWED_DRIVER_DOC_MIME_TYPES.has(mimeType)) {
    throw new Error(
      `Documento ${label}: formato non supportato. Usa solo PDF, PNG o JPEG`
    );
  }
  if (declaredSize <= 0) {
    throw new Error(`Documento ${label}: dimensione non valida`);
  }
  if (declaredSize > MAX_DRIVER_DOC_BYTES) {
    throw new Error(`Documento ${label}: dimensione massima consentita 5 MB`);
  }

  const binary = parseBase64Payload(rawBase64);
  if (!binary) {
    throw new Error(`Documento ${label}: contenuto base64 non valido`);
  }
  if (binary.length !== declaredSize) {
    throw new Error(`Documento ${label}: dimensione dichiarata non coerente`);
  }
  if (!matchesMimeSignature(mimeType, binary)) {
    throw new Error(`Documento ${label}: il file non rispetta il formato dichiarato`);
  }

  const encryptedBlob = encryptBinary(binary);
  if (!encryptedBlob) {
    throw new Error(`Documento ${label}: impossibile cifrare il file`);
  }

  return {
    document: {
      kind,
      originalFileName,
      mimeType,
      sizeBytes: declaredSize,
      sha256: crypto.createHash('sha256').update(binary).digest('hex'),
      encryptedBlob,
    },
    attachment: {
      filename: `${kind}-${sanitizeFileName(originalFileName, 'document')}`,
      content: binary,
      contentType: mimeType,
    },
  };
}

async function applyDriverVerificationOutcome(user, latestRequest) {
  if (!user || !latestRequest) {
    return;
  }

  const status = latestRequest.status;
  let shouldSave = false;

  if (
    (status === 'rejected' || status === 'denied') &&
    user.identityStatus === 'pending' &&
    user.role !== 'driver'
  ) {
    user.identityStatus = 'unverified';
    shouldSave = true;
  }

  if (
    (status === 'submitted' || status === 'in_review') &&
    user.identityStatus !== 'pending' &&
    user.role !== 'driver'
  ) {
    user.identityStatus = 'pending';
    shouldSave = true;
  }

  if (status === 'approved') {
    if (user.role !== 'driver') {
      user.role = 'driver';
      shouldSave = true;
    }
    if (user.identityStatus !== 'verified') {
      user.identityStatus = 'verified';
      shouldSave = true;
    }
    if (!user.identityVerifiedAt) {
      user.identityVerifiedAt = latestRequest.review?.reviewedAt || new Date();
      shouldSave = true;
    }
  }

  if (shouldSave) {
    await user.save();
  }
}

async function issueTokens(userId) {
  const refreshToken = createRefreshToken();
  const sid = createSessionId();
  const now = new Date();

  await Session.create({
    user: userId,
    refreshToken,
    sid,
    expiresAt: refreshExpirationDate(now),
    lastSeenAt: now,
    idleExpiresAt: idleExpirationDate(now),
  });

  const accessToken = createAccessToken(userId, sid);

  return { accessToken, refreshToken };
}


router.get(
  '/oauth/callback',
  asyncHandler(async (req, res) => {
    const { state } = req.query;

    if (!state) {
      return res.status(400).json({ message: 'State mancante' });
    }

    let decodedState;

    try {
      decodedState = decodeOauthState(state);
    } catch (error) {
      return res.status(400).json({ message: 'State non valida' });
    }

    const { provider, role, nonce } = decodedState;
    const callbackRedirectUri = decodedState.redirectUri;

    if (!provider || !OAUTH_PROVIDERS[provider]) {
      return res.status(400).json({ message: 'Provider non valido' });
    }

    const redirectUri = resolveRedirectUri(req);
    const providerConfig = OAUTH_PROVIDERS[provider];
    const metadata = await getOidcMetadata(provider);

    if (!metadata || !metadata.token_endpoint) {
      return res
        .status(500)
        .json({ message: 'Configurazione OAuth non disponibile' });
    }

    if (!req.query.code) {
      return res.status(400).json({ message: 'Codice OAuth mancante' });
    }

    const tokenResponse = await fetch(metadata.token_endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code: req.query.code,
        redirect_uri: redirectUri,
        client_id: providerConfig.clientId,
        client_secret: providerConfig.clientSecret,
      }),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text();
      let errorDetails = errorText;
      try {
        errorDetails = JSON.parse(errorText);
      } catch (error) {
        // keep raw text
      }
      console.warn('OAuth token exchange failed', {
        provider,
        status: tokenResponse.status,
        details: errorDetails,
      });
      return res.status(401).json({
        message: 'Token OAuth non valido',
        details: errorDetails,
      });
    }

    const tokenSet = await tokenResponse.json();
    let profile = {};

    if (metadata.userinfo_endpoint && tokenSet.access_token) {
      try {
        const userinfoResponse = await fetch(metadata.userinfo_endpoint, {
          headers: { Authorization: `Bearer ${tokenSet.access_token}` },
        });
        if (userinfoResponse.ok) {
          profile = await userinfoResponse.json();
        }
      } catch (error) {
        // ignore userinfo errors
      }
    }

    if (!profile.sub && tokenSet.id_token) {
      const [, payload] = tokenSet.id_token.split('.');
      if (payload) {
        profile = {
          ...profile,
          ...JSON.parse(Buffer.from(payload, 'base64url').toString('utf-8')),
        };
      }
    }

    if (profile.nonce && profile.nonce !== nonce) {
      return res.status(400).json({ message: 'Nonce non valida' });
    }

    let user;
    let isNewUser = false;

    try {
      const result = await resolveUserFromProfile(provider, profile, role);
      user = result.user;
      isNewUser = result.isNewUser;
    } catch (error) {
      if (error?.code === 11000) {
        console.warn('Duplicate key during OAuth user resolution', {
          provider,
          keyPattern: error?.keyPattern,
          keyValue: error?.keyValue,
        });

        const duplicateProviderId = profile.sub || profile.providerId;
        const duplicateEmail =
          typeof profile.email === 'string' ? profile.email.toLowerCase() : null;

        const duplicateSelectors = [];
        if (provider && duplicateProviderId) {
          duplicateSelectors.push({ provider, providerId: duplicateProviderId });
        }
        if (duplicateEmail) {
          duplicateSelectors.push({ email: duplicateEmail });
        }

        if (duplicateSelectors.length > 0) {
          const recoveredUser = await User.findOne({ $or: duplicateSelectors });
          if (recoveredUser) {
            user = recoveredUser;
            isNewUser = false;
          } else {
            return res.status(409).json({ message: 'Account già registrato, riprova il login' });
          }
        } else {
          return res.status(409).json({ message: 'Account già registrato, riprova il login' });
        }
      } else if (error.message === 'provider_id_mancante') {
        return res.status(400).json({ message: 'Provider ID mancante' });
      }
      if (error.message === 'email_mancante') {
        return res.status(400).json({ message: 'Email mancante' });
      }
      if (error.message === 'provider_gia_associato') {
        return res
          .status(409)
          .json({ message: 'Account già associato ad un provider diverso' });
      }
      if (error.message === 'email_non_verificata_provider') {
        return res.status(403).json({ message: 'Email del provider non verificata' });
      }
      if (error.message === 'dominio_non_consentito') {
        return res.status(403).json({ message: 'Accesso consentito solo con email UniTrento' });
      }
      throw error;
    }

    if (isNewUser) {
      void sendWelcomeEmail({ to: user.email, name: user.name }).catch((error) => {
        console.error('Invio mail di benvenuto fallito', {
          userId: user._id.toString(),
          error: error.message,
        });
      });
    }

    const tokens = await issueTokens(user._id);

    if (callbackRedirectUri) {
      const redirectUrl = safeRedirectUri(callbackRedirectUri);

      if (!redirectUrl) {
        return res.status(400).json({ message: 'redirectUri non valida' });
      }

      redirectUrl.searchParams.set('accessToken', tokens.accessToken);
      redirectUrl.searchParams.set('refreshToken', tokens.refreshToken);
      redirectUrl.searchParams.set('provider', provider);
      return res.redirect(redirectUrl.toString());
    }

    return res.json({ user, ...tokens, provider });
  })
);

router.get(
  '/oauth/:provider',
  asyncHandler(async (req, res) => {
    const { provider } = req.params;
    const { role = 'passenger', redirectUri: clientRedirectUri } = req.query;

    if (!['driver', 'passenger'].includes(role)) {
      return res.status(400).json({ message: 'Ruolo non valido' });
    }

    const providerConfig = OAUTH_PROVIDERS[provider];

    if (!providerConfig) {
      return res.status(404).json({ message: 'Provider non supportato' });
    }

    const redirectUri = resolveRedirectUri(req);
    const metadata = await getOidcMetadata(provider);

    if (!metadata || !metadata.authorization_endpoint) {
      return res
        .status(500)
        .json({ message: 'Configurazione OAuth non disponibile' });
    }

    const nonce = crypto.randomBytes(16).toString('hex');
    const state = createOauthState({ provider, role, nonce, redirectUri: clientRedirectUri });
    const authUrl = new URL(metadata.authorization_endpoint);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('client_id', providerConfig.clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('scope', providerConfig.scope);
    authUrl.searchParams.set('state', state);
    authUrl.searchParams.set('nonce', nonce);

    return res.redirect(authUrl);
  })
);

const OAUTH_PROVIDERS = {
  google: {
    issuer: 'https://accounts.google.com',
    clientId: OAUTH_GOOGLE_CLIENT_ID,
    clientSecret: OAUTH_GOOGLE_CLIENT_SECRET,
    scope: 'openid email profile',
  },
  unitn: {
    issuer: OAUTH_UNITN_ISSUER,
    clientId: OAUTH_UNITN_CLIENT_ID,
    clientSecret: OAUTH_UNITN_CLIENT_SECRET,
    scope: 'openid email profile',
  },
};

const oauthMetadataCache = new Map();

function resolveRedirectUri(req) {
  if (OAUTH_REDIRECT_URI) {
    return OAUTH_REDIRECT_URI;
  }

  return `${req.protocol}://${req.get('host')}/auth/oauth/callback`;
}

function createOauthState(payload) {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '10m' });
}

function safeRedirectUri(value) {
  if (!value || typeof value !== 'string') {
    return null;
  }

  try {
    const uri = new URL(value);
    if (!['https:', 'http:', 'exp:'].includes(uri.protocol)) {
      return null;
    }
    return uri;
  } catch (error) {
    return null;
  }
}

function decodeOauthState(stateToken) {
  return jwt.verify(stateToken, JWT_SECRET);
}

async function getOidcMetadata(provider) {
  const config = OAUTH_PROVIDERS[provider];

  if (!config || !config.issuer || !config.clientId || !config.clientSecret) {
    return null;
  }

  if (oauthMetadataCache.has(provider)) {
    return oauthMetadataCache.get(provider);
  }

  const response = await fetch(
    `${config.issuer.replace(/\/$/, '')}/.well-known/openid-configuration`
  );

  if (!response.ok) {
    return null;
  }

  const metadata = await response.json();

  oauthMetadataCache.set(provider, metadata);
  return metadata;
}

async function resolveUserFromProfile(provider, profile, role) {
  const providerId = profile.sub || profile.providerId;

  if (!providerId) {
    throw new Error('provider_id_mancante');
  }

  let user = await User.findOne({ provider, providerId });

  if (!user && profile.email) {
    user = await User.findOne({ email: profile.email });
  }

  if (user && user.provider && user.provider !== provider && user.provider !== 'local') {
    throw new Error('provider_gia_associato');
  }

  if (!user && !profile.email) {
    throw new Error('email_mancante');
  }

  const profileEmail = typeof profile.email === 'string' ? profile.email.trim() : '';
  const fallbackEmail = typeof user?.email === 'string' ? user.email.trim() : '';
  const effectiveEmail = profileEmail || fallbackEmail;

  if (!effectiveEmail) {
    throw new Error('email_mancante');
  }

  const providerEmailVerified = profile.email_verified;
  const isVerifiedEmail =
    providerEmailVerified === true || providerEmailVerified === 'true';
  if (providerEmailVerified !== undefined && !isVerifiedEmail) {
    throw new Error('email_non_verificata_provider');
  }

  const normalizedEmail = effectiveEmail.toLowerCase();
  const allowedDomain = isUnitnEmail(normalizedEmail);
  const shouldAutoVerifyFromGoogle = provider === 'google' && allowedDomain;

  if (!allowedDomain) {
    throw new Error('dominio_non_consentito');
  }

  const unitnProfile = provider === 'unitn';
  const universityId = unitnProfile
    ? profile.universityId || profile.studentId || profile.uid || null
    : null;
  const unitnId = unitnProfile
    ? profile.unitnId || profile.studentId || profile.uid || null
    : null;
  const eduPersonPrincipalName = unitnProfile
    ? profile.eduPersonPrincipalName || profile.eppn || profile.upn || null
    : null;

  if (!user) {
    const createPayload = {
      email: effectiveEmail.toLowerCase(),
      password: `oauth-${provider}-${Date.now()}`,
      name: profile.name,
      role,
      provider,
      providerId,
      emailVerifiedAt: new Date(),
    };

    if (shouldAutoVerifyFromGoogle) {
      createPayload.identityStatus = 'verified';
      createPayload.identityProvider = 'unitn';
      createPayload.identityVerifiedAt = new Date();
    }

    if (universityId) {
      createPayload.universityId = universityId;
    }
    if (unitnId) {
      createPayload.unitnId = unitnId;
    }
    if (eduPersonPrincipalName) {
      createPayload.eduPersonPrincipalName = eduPersonPrincipalName;
    }

    user = await User.create(createPayload);
    return { user, isNewUser: true };
  }

  if (user.provider === 'local' || !user.provider) {
    user.provider = provider;
  }

  if (!user.providerId) {
    user.providerId = providerId;
  }

  if (provider === 'unitn') {
    if (universityId && !user.universityId) {
      user.universityId = universityId;
    }
    if (unitnId && !user.unitnId) {
      user.unitnId = unitnId;
    }
    if (eduPersonPrincipalName && !user.eduPersonPrincipalName) {
      user.eduPersonPrincipalName = eduPersonPrincipalName;
    }
  }

  if (!user.name && profile.name) {
    user.name = profile.name;
  }

  if (!user.role && role) {
    user.role = role;
  }

  if (!user.emailVerifiedAt) {
    user.emailVerifiedAt = new Date();
    user.verificationTokenHash = undefined;
    user.verificationExpiresAt = undefined;
  }

  if (shouldAutoVerifyFromGoogle) {
    if (user.identityStatus !== 'verified') {
      user.identityStatus = 'verified';
    }
    if (user.identityProvider !== 'unitn') {
      user.identityProvider = 'unitn';
    }
    if (!user.identityVerifiedAt) {
      user.identityVerifiedAt = new Date();
    }
  }

  await user.save();
  return { user, isNewUser: false };
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    return res.status(410).json({
      message: 'Registrazione locale disabilitata: usa il login OAuth',
    });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    return res.status(410).json({
      message: 'Login email/password disabilitato: usa il login OAuth',
    });
  })
);

router.post(
  '/demo-guest',
  asyncHandler(async (_req, res) => {
    const guestEmail = 'guest.demo@unitn.it';
    const guestProvider = 'google';
    const guestProviderId = 'demo-guest-user';

    let user = await User.findOne({
      $or: [
        { email: guestEmail },
        { provider: guestProvider, providerId: guestProviderId },
      ],
    });

    if (!user) {
      user = await User.create({
        email: guestEmail,
        password: `demo-guest-${Date.now()}`,
        name: 'Guest Demo',
        role: 'passenger',
        provider: guestProvider,
        providerId: guestProviderId,
        emailVerifiedAt: new Date(),
        identityStatus: 'verified',
        identityProvider: 'unitn',
        identityVerifiedAt: new Date(),
      });
    } else {
      user.email = guestEmail;
      user.name = user.name || 'Guest Demo';
      user.role = user.role || 'passenger';
      user.provider = guestProvider;
      user.providerId = guestProviderId;
      user.emailVerifiedAt = user.emailVerifiedAt || new Date();
      user.identityStatus = 'verified';
      user.identityProvider = 'unitn';
      user.identityVerifiedAt = user.identityVerifiedAt || new Date();
      await user.save();
    }

    const tokens = await issueTokens(user._id);
    return res.json({ user, ...tokens, mode: 'demo-guest' });
  })
);

router.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body;

    if (!refreshToken) {
      return res.status(400).json({ message: 'Refresh token mancante' });
    }

    const session = await Session.findOne({ refreshToken });

    if (!session) {
      return res.status(401).json({ message: 'Refresh token non valido' });
    }

    const now = new Date();

    if (session.expiresAt < now) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Refresh token scaduto' });
    }

    if (session.idleExpiresAt && session.idleExpiresAt < now) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Sessione inattiva scaduta' });
    }

    const user = await User.findById(session.user);

    if (!user) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Utente non trovato' });
    }

    await Session.deleteOne({ _id: session._id });

    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens });
  })
);

router.get(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    const latestDriverVerification = await DriverVerificationRequest.findOne({
      user: req.user._id,
    }).sort({ createdAt: -1 });

    await applyDriverVerificationOutcome(req.user, latestDriverVerification);

    const user = req.user.toJSON();

    return res.json({
      user,
      verification: user.verification,
      gdpr: user.gdpr,
      driverVerification: serializeDriverVerificationRequest(latestDriverVerification),
    });
  })
);

router.get(
  '/me/export',
  authenticate,
  asyncHandler(async (req, res) => {
    const userId = req.user?._id;

    if (!userId) {
      return res.status(400).json({ message: 'Utente non valido' });
    }

    const now = new Date();
    const requestId = crypto.randomBytes(12).toString('hex');
    const gdprAudit = req.user.gdprAudit?.toObject?.() ?? req.user.gdprAudit ?? {};
    const dataExport = gdprAudit.dataExport || {};

    req.user.gdprAudit = {
      ...gdprAudit,
      dataExport: {
        ...dataExport,
        requestedAt: dataExport.requestedAt || now,
        fulfilledAt: now,
        requestId,
      },
    };
    await req.user.save();

    const [
      ridesAsDriver,
      bookings,
      requestedTrips,
      rewardTransactions,
      reports,
      reviews,
      driverVerificationRequests,
      publicMessages,
    ] = await Promise.all([
      Ride.find({ driverId: userId }).sort({ time: -1 }).lean(),
      Booking.find({ $or: [{ passengerId: userId }, { driverId: userId }] })
        .sort({ createdAt: -1 })
        .lean(),
      RequestedTrip.find({ userId }).sort({ createdAt: -1 }).lean(),
      RewardTransaction.find({ user: userId }).sort({ createdAt: -1 }).lean(),
      Report.find({ senderId: userId }).sort({ createdAt: -1 }).lean(),
      Review.find({ $or: [{ reviewerId: userId }, { revieweeId: userId }] })
        .sort({ createdAt: -1 })
        .lean(),
      DriverVerificationRequest.find({ user: userId }).sort({ createdAt: -1 }).lean(),
      Message.find({ sender: userId, booking: null }).sort({ timestamp: -1 }).lean(),
    ]);

    const exportUser = req.user.toJSON();
    const profileSettings = exportUser.profileSettings || {};
    const verification = exportUser.verification || {};
    const gdpr = exportUser.gdpr || {};

    const metaHeaders = ['requestId', 'exportedAt', 'userId'];
    const metaRows = [
      {
        requestId,
        exportedAt: now.toISOString(),
        userId: userId.toString(),
      },
    ];

    const profileHeaders = [
      'userId',
      'email',
      'name',
      'provider',
      'role',
      'rewardBalance',
      'rewardLifetimePoints',
      'driverRatingAvg',
      'driverRatingCount',
      'driverTrustScore',
      'bio',
      'musicGenres',
      'talkativeness',
      'petsAllowed',
      'studyPathType',
      'studyCourseName',
      'emailVerifiedAt',
      'identityStatus',
      'identityProvider',
      'identityVerifiedAt',
      'termsAcceptedAt',
      'privacyAcceptedAt',
      'dataExportRequestedAt',
      'dataExportedAt',
      'deletionRequestedAt',
      'deletionScheduledFor',
      'deletionProcessedAt',
      'retentionUntil',
      'createdAt',
      'updatedAt',
    ];
    const profileRows = [
      {
        userId: exportUser._id?.toString?.() || exportUser._id || '',
        email: exportUser.email || '',
        name: exportUser.name || '',
        provider: exportUser.provider || '',
        role: exportUser.role || '',
        rewardBalance: exportUser.rewardBalance ?? '',
        rewardLifetimePoints: exportUser.rewardLifetimePoints ?? '',
        driverRatingAvg: exportUser.driverRatingAvg ?? '',
        driverRatingCount: exportUser.driverRatingCount ?? '',
        driverTrustScore: exportUser.driverTrustScore ?? '',
        bio: profileSettings.bio || '',
        musicGenres: formatArray(profileSettings.musicGenres),
        talkativeness: profileSettings.talkativeness || '',
        petsAllowed: formatBool(profileSettings.petsAllowed),
        studyPathType: profileSettings.studyPathType || '',
        studyCourseName: profileSettings.studyCourseName || '',
        emailVerifiedAt: formatIso(verification.emailVerifiedAt),
        identityStatus: verification.identityStatus || '',
        identityProvider: verification.identityProvider || '',
        identityVerifiedAt: formatIso(verification.identityVerifiedAt),
        termsAcceptedAt: formatIso(gdpr.termsAcceptedAt),
        privacyAcceptedAt: formatIso(gdpr.privacyAcceptedAt),
        dataExportRequestedAt: formatIso(gdpr.dataExportRequestedAt),
        dataExportedAt: formatIso(gdpr.dataExportedAt),
        deletionRequestedAt: formatIso(gdpr.deletionRequestedAt),
        deletionScheduledFor: formatIso(gdpr.deletionScheduledFor),
        deletionProcessedAt: formatIso(gdpr.deletionProcessedAt),
        retentionUntil: formatIso(gdpr.retentionUntil),
        createdAt: formatIso(exportUser.createdAt),
        updatedAt: formatIso(exportUser.updatedAt),
      },
    ];

    const rideHeaders = [
      'rideId',
      'driverId',
      'time',
      'fromName',
      'fromPlaceId',
      'fromLat',
      'fromLng',
      'toName',
      'toPlaceId',
      'toLat',
      'toLng',
      'seats',
      'luggage',
      'price',
      'status',
      'startedAt',
      'completedAt',
      'passengersCount',
      'rewardsGranted',
      'rewardPointsGranted',
      'shareLink',
      'createdAt',
      'updatedAt',
    ];
    const ridesRows = ridesAsDriver.map((ride) => {
      const fromCoords = ride?.from?.geometry?.coordinates || [];
      const toCoords = ride?.to?.geometry?.coordinates || [];
      return {
        rideId: ride?._id?.toString?.() || '',
        driverId: ride?.driverId?.toString?.() || ride?.driverId || '',
        time: formatIso(ride?.time),
        fromName: ride?.from?.name || '',
        fromPlaceId: ride?.from?.placeId || '',
        fromLat: fromCoords.length >= 2 ? fromCoords[1] : '',
        fromLng: fromCoords.length >= 2 ? fromCoords[0] : '',
        toName: ride?.to?.name || '',
        toPlaceId: ride?.to?.placeId || '',
        toLat: toCoords.length >= 2 ? toCoords[1] : '',
        toLng: toCoords.length >= 2 ? toCoords[0] : '',
        seats: ride?.seats ?? '',
        luggage: ride?.luggage ?? '',
        price: ride?.price ?? '',
        status: ride?.status || '',
        startedAt: formatIso(ride?.startedAt),
        completedAt: formatIso(ride?.completedAt),
        passengersCount: Array.isArray(ride?.passengers) ? ride.passengers.length : 0,
        rewardsGranted: formatBool(ride?.rewardsGranted),
        rewardPointsGranted: ride?.rewardPointsGranted ?? '',
        shareLink: ride?.shareLink || '',
        createdAt: formatIso(ride?.createdAt),
        updatedAt: formatIso(ride?.updatedAt),
      };
    });

    const ridePassengersHeaders = ['rideId', 'passengerId', 'seats', 'luggage', 'bookingId'];
    const ridePassengersRows = ridesAsDriver.flatMap((ride) => {
      const rideId = ride?._id?.toString?.() || '';
      const passengers = Array.isArray(ride?.passengers) ? ride.passengers : [];
      return passengers.map((entry) => ({
        rideId,
        passengerId: entry?.passenger?.toString?.() || entry?.passenger || '',
        seats: entry?.seats ?? '',
        luggage: entry?.luggage ?? '',
        bookingId: entry?.booking?.toString?.() || entry?.booking || '',
      }));
    });

    const bookingHeaders = [
      'bookingId',
      'rideId',
      'passengerId',
      'driverId',
      'time',
      'fromName',
      'fromPlaceId',
      'toName',
      'toPlaceId',
      'seats',
      'luggage',
      'price',
      'status',
      'specialRequestText',
      'specialRequestStatus',
      'specialRequestSurchargeAmount',
      'createdAt',
      'updatedAt',
    ];
    const bookingRows = bookings.map((booking) => ({
      bookingId: booking?._id?.toString?.() || '',
      rideId: booking?.ride?.toString?.() || booking?.ride || '',
      passengerId: booking?.passengerId?.toString?.() || booking?.passengerId || '',
      driverId: booking?.driverId?.toString?.() || booking?.driverId || '',
      time: formatIso(booking?.time),
      fromName: booking?.from?.name || '',
      fromPlaceId: booking?.from?.placeId || '',
      toName: booking?.to?.name || '',
      toPlaceId: booking?.to?.placeId || '',
      seats: booking?.seats ?? '',
      luggage: booking?.luggage ?? '',
      price: booking?.price ?? '',
      status: booking?.status || '',
      specialRequestText: booking?.specialRequest?.text || '',
      specialRequestStatus: booking?.specialRequest?.status || '',
      specialRequestSurchargeAmount: booking?.specialRequest?.surchargeAmount ?? '',
      createdAt: formatIso(booking?.createdAt),
      updatedAt: formatIso(booking?.updatedAt),
    }));

    const requestedTripHeaders = [
      'requestedTripId',
      'fromName',
      'fromPlaceId',
      'fromCity',
      'toName',
      'toPlaceId',
      'toCity',
      'date',
      'seats',
      'luggage',
      'status',
      'createdAt',
      'updatedAt',
    ];
    const requestedTripRows = requestedTrips.map((trip) => ({
      requestedTripId: trip?._id?.toString?.() || '',
      fromName: trip?.from?.name || '',
      fromPlaceId: trip?.from?.placeId || '',
      fromCity: trip?.from?.city || '',
      toName: trip?.to?.name || '',
      toPlaceId: trip?.to?.placeId || '',
      toCity: trip?.to?.city || '',
      date: formatIso(trip?.date),
      seats: trip?.seats ?? '',
      luggage: trip?.luggage ?? '',
      status: trip?.status || '',
      createdAt: formatIso(trip?.createdAt),
      updatedAt: formatIso(trip?.updatedAt),
    }));

    const rewardTransactionHeaders = [
      'transactionId',
      'rewardId',
      'rewardIdPremio',
      'rewardName',
      'pointsSpent',
      'balanceAfter',
      'createdAt',
      'updatedAt',
    ];
    const rewardTransactionRows = rewardTransactions.map((transaction) => ({
      transactionId: transaction?.transactionId || transaction?._id?.toString?.() || '',
      rewardId: transaction?.reward?.toString?.() || transaction?.reward || '',
      rewardIdPremio: transaction?.rewardIdPremio || '',
      rewardName: transaction?.rewardName || '',
      pointsSpent: transaction?.pointsSpent ?? '',
      balanceAfter: transaction?.balanceAfter ?? '',
      createdAt: formatIso(transaction?.createdAt),
      updatedAt: formatIso(transaction?.updatedAt),
    }));

    const reportHeaders = [
      'ticketId',
      'reportType',
      'status',
      'subject',
      'description',
      'source',
      'attachmentsCount',
      'createdAt',
      'updatedAt',
    ];
    const reportRows = reports.map((report) => ({
      ticketId: report?.ticketId || report?._id?.toString?.() || '',
      reportType: report?.reportType || '',
      status: report?.status || '',
      subject: report?.subject || '',
      description: report?.description || '',
      source: report?.source || '',
      attachmentsCount: Array.isArray(report?.attachments) ? report.attachments.length : 0,
      createdAt: formatIso(report?.createdAt),
      updatedAt: formatIso(report?.updatedAt),
    }));

    const reviewHeaders = [
      'reviewId',
      'rideId',
      'bookingId',
      'reviewerId',
      'revieweeId',
      'rating',
      'comment',
      'status',
      'moderationReason',
      'createdAt',
      'updatedAt',
    ];
    const reviewRows = reviews.map((review) => ({
      reviewId: review?._id?.toString?.() || '',
      rideId: review?.rideId?.toString?.() || review?.rideId || '',
      bookingId: review?.bookingId?.toString?.() || review?.bookingId || '',
      reviewerId: review?.reviewerId?.toString?.() || review?.reviewerId || '',
      revieweeId: review?.revieweeId?.toString?.() || review?.revieweeId || '',
      rating: review?.rating ?? '',
      comment: review?.comment || '',
      status: review?.status || '',
      moderationReason: review?.moderationReason || '',
      createdAt: formatIso(review?.createdAt),
      updatedAt: formatIso(review?.updatedAt),
    }));

    const driverVerificationHeaders = [
      'requestId',
      'status',
      'submittedAt',
      'reviewedAt',
      'reviewNotes',
      'createdAt',
      'updatedAt',
    ];
    const driverVerificationRows = driverVerificationRequests.map((request) => ({
      requestId: request?._id?.toString?.() || '',
      status: normalizeDriverVerificationStatus(request?.status),
      submittedAt: formatIso(request?.submittedAt || request?.createdAt),
      reviewedAt: formatIso(request?.review?.reviewedAt),
      reviewNotes: request?.review?.notes || '',
      createdAt: formatIso(request?.createdAt),
      updatedAt: formatIso(request?.updatedAt),
    }));

    const driverVerificationDocumentHeaders = [
      'requestId',
      'kind',
      'originalFileName',
      'mimeType',
      'sizeBytes',
      'sha256',
    ];
    const driverVerificationDocumentRows = driverVerificationRequests.flatMap((request) => {
      const requestIdValue = request?._id?.toString?.() || '';
      const documents = Array.isArray(request?.documents) ? request.documents : [];
      return documents.map((doc) => ({
        requestId: requestIdValue,
        kind: doc?.kind || '',
        originalFileName: doc?.originalFileName || '',
        mimeType: doc?.mimeType || '',
        sizeBytes: doc?.sizeBytes ?? '',
        sha256: doc?.sha256 || '',
      }));
    });

    const messageHeaders = [
      'messageId',
      'rideId',
      'senderId',
      'type',
      'text',
      'timestamp',
      'metadata',
      'createdAt',
      'updatedAt',
    ];
    const messageRows = publicMessages.map((message) => {
      const sanitized = serializeExportMessage(message);
      return {
        messageId: sanitized?._id?.toString?.() || sanitized?._id || '',
        rideId: sanitized?.ride?.toString?.() || sanitized?.ride || '',
        senderId: sanitized?.sender?.toString?.() || sanitized?.sender || '',
        type: sanitized?.type || '',
        text: sanitized?.text || '',
        timestamp: formatIso(sanitized?.timestamp),
        metadata: sanitized?.metadata ? JSON.stringify(sanitized.metadata) : '',
        createdAt: formatIso(sanitized?.createdAt),
        updatedAt: formatIso(sanitized?.updatedAt),
      };
    });

    const files = [
      { name: 'meta.csv', content: buildCsv(metaRows, metaHeaders), rows: metaRows.length },
      { name: 'profile.csv', content: buildCsv(profileRows, profileHeaders), rows: profileRows.length },
      { name: 'rides_driver.csv', content: buildCsv(ridesRows, rideHeaders), rows: ridesRows.length },
      { name: 'rides_passengers.csv', content: buildCsv(ridePassengersRows, ridePassengersHeaders), rows: ridePassengersRows.length },
      { name: 'bookings.csv', content: buildCsv(bookingRows, bookingHeaders), rows: bookingRows.length },
      { name: 'requested_trips.csv', content: buildCsv(requestedTripRows, requestedTripHeaders), rows: requestedTripRows.length },
      { name: 'reward_transactions.csv', content: buildCsv(rewardTransactionRows, rewardTransactionHeaders), rows: rewardTransactionRows.length },
      { name: 'reports.csv', content: buildCsv(reportRows, reportHeaders), rows: reportRows.length },
      { name: 'reviews.csv', content: buildCsv(reviewRows, reviewHeaders), rows: reviewRows.length },
      { name: 'driver_verification_requests.csv', content: buildCsv(driverVerificationRows, driverVerificationHeaders), rows: driverVerificationRows.length },
      { name: 'driver_verification_documents.csv', content: buildCsv(driverVerificationDocumentRows, driverVerificationDocumentHeaders), rows: driverVerificationDocumentRows.length },
      { name: 'messages_public.csv', content: buildCsv(messageRows, messageHeaders), rows: messageRows.length },
    ];

    const manifestHeaders = ['file', 'rows'];
    const manifestRows = files.map((file) => ({ file: file.name, rows: file.rows }));
    files.unshift({ name: 'manifest.csv', content: buildCsv(manifestRows, manifestHeaders), rows: manifestRows.length });

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'trentingo-export-'));
    try {
      await Promise.all(
        files.map((file) => fs.writeFile(path.join(tempDir, file.name), file.content, 'utf8'))
      );

      const filename = `trentingo-data-export-${now.toISOString().slice(0, 10)}.zip`;
      res.status(200);
      await streamZipFromDirectory(res, tempDir, filename);
      return;
    } finally {
      await fs.rm(tempDir, { recursive: true, force: true });
    }
  })
);

router.patch(
  '/me/profile-settings',
  authenticate,
  asyncHandler(async (req, res) => {
    const nextSettings = normalizeProfileSettings(req.body || {});
    req.user.profileSettings = nextSettings;
    await req.user.save();

    return res.json({
      message: 'Profilo aggiornato con successo',
      profileSettings: req.user.profileSettings,
      user: req.user.toJSON(),
    });
  })
);

router.get(
  '/users/:userId/public',
  authenticate,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.userId)
      .select('nameEncrypted role profileSettings driverRatingAvg driverRatingCount driverTrustScore');

    if (!user) {
      return res.status(404).json({ message: 'Utente non trovato' });
    }

    const userPayload = user.toJSON();

    return res.json({
      user: {
        id: userPayload._id?.toString?.() || userPayload._id,
        name: userPayload.name || 'Utente',
        role: userPayload.role || 'passenger',
        profileSettings: userPayload.profileSettings || {},
        driverRatingAvg: userPayload.driverRatingAvg ?? null,
        driverRatingCount: Number(userPayload.driverRatingCount || 0),
        driverTrustScore: userPayload.driverTrustScore ?? null,
      },
    });
  })
);

router.post(
  '/driver-verification/request',
  authenticate,
  asyncHandler(async (req, res) => {
    if (req.user.role === 'driver' && req.user.identityStatus === 'verified') {
      return res
        .status(409)
        .json({ message: 'Sei già abilitato come autista verificato' });
    }

    const activeRequest = await DriverVerificationRequest.findOne({
      user: req.user._id,
      status: { $in: DRIVER_VERIFICATION_ACTIVE_STATUSES },
    }).sort({ createdAt: -1 });

    if (activeRequest) {
      return res.status(409).json({
        message:
          'Hai già una richiesta attiva. Attendi la verifica prima di inviarne una nuova',
      });
    }

    const { licenseDocument, rcAutoCoverageDocument, insuranceOrRevisionDocument } =
      req.body || {};
    const coverageDocument = rcAutoCoverageDocument || insuranceOrRevisionDocument;

    let preparedLicense;
    let preparedCoverage;

    try {
      preparedLicense = buildDriverDocument(
        licenseDocument,
        'license',
        'Patente'
      );
      preparedCoverage = buildDriverDocument(
        coverageDocument,
        'rc_auto_coverage',
        'Copertura RC Auto'
      );
    } catch (error) {
      return res.status(400).json({ message: error.message });
    }

    const previousIdentityStatus = req.user.identityStatus;
    const previousRole = req.user.role;
    const previousIdentityVerifiedAt = req.user.identityVerifiedAt;

    if (req.user.role !== 'driver') {
      req.user.identityStatus = 'pending';
    }
    await req.user.save();

    const driverVerificationRequest = await DriverVerificationRequest.create({
      user: req.user._id,
      status: 'submitted',
      documents: [preparedLicense.document, preparedCoverage.document],
      submittedAt: new Date(),
    });

    const operatorEmail = resolveDriverVerificationOperatorEmail();
    const subject = `Nuova richiesta verifica autista - ${req.user.email}`;
    const text = [
      'Nuova richiesta per diventare autista.',
      '',
      `Utente: ${req.user.name || 'N/D'} <${req.user.email}>`,
      `User ID: ${req.user._id.toString()}`,
      `Request ID: ${driverVerificationRequest._id.toString()}`,
      `Inviata il: ${driverVerificationRequest.submittedAt.toISOString()}`,
      '',
      'In allegato i documenti caricati (patente e copertura RC Auto).',
    ].join('\n');

    try {
      await sendEmail({
        to: operatorEmail,
        subject,
        text,
        attachments: [preparedLicense.attachment, preparedCoverage.attachment],
      });
    } catch (error) {
      await DriverVerificationRequest.deleteOne({
        _id: driverVerificationRequest._id,
      });
      req.user.identityStatus = previousIdentityStatus;
      req.user.role = previousRole;
      req.user.identityVerifiedAt = previousIdentityVerifiedAt;
      await req.user.save();
      return res.status(502).json({
        message:
          "Impossibile inoltrare i documenti all'operatore. Riprova tra qualche minuto",
      });
    }

    return res.status(201).json({
      message: 'Richiesta inviata con successo',
      user: req.user.toJSON(),
      driverVerification: serializeDriverVerificationRequest(
        driverVerificationRequest
      ),
    });
  })
);

router.post(
  '/thanks-email',
  authenticate,
  asyncHandler(async (req, res) => {
    const recipient = req.user?.email;

    if (!recipient) {
      return res.status(400).json({ message: 'Email utente non disponibile' });
    }

    await sendProfileThanksEmail({ to: recipient });
    return res.status(200).json({ message: 'Email inviata con successo' });
  })
);

router.delete(
  '/account',
  authenticate,
  asyncHandler(async (req, res) => {
    if (!req.user?._id) {
      return res.status(400).json({ message: 'Utente non valido' });
    }

    await anonymizeUserAccount(req.user, { reason: 'user_request' });

    return res.status(200).json({ message: 'Account anonimizzato con successo' });
  })
);

router.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const { refreshToken } = req.body || {};
    let session = null;

    if (refreshToken) {
      session = await Session.findOne({ refreshToken });
    } else {
      const authHeader = req.headers.authorization;

      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        return res.status(401).json({ message: 'Token mancante o non valido' });
      }

      const token = authHeader.replace('Bearer ', '');

      try {
        const payload = jwt.verify(token, JWT_SECRET);
        if (payload.sid) {
          session = await Session.findOne({
            sid: payload.sid,
            user: payload.sub,
          });
        }
      } catch (error) {
        return res.status(401).json({ message: 'Token non valido' });
      }
    }

    if (!session) {
      return res.status(200).json({ message: 'Logout completato' });
    }

    await Session.deleteOne({ _id: session._id });

    return res.status(200).json({ message: 'Logout completato' });
  })
);

router.post(
  '/verify-mock',
  authenticate,
  asyncHandler(async (req, res) => {
    req.user.isVerified = true;
    req.user.role = 'driver';
    req.user.identityStatus = 'verified'; // <--- AGGIUNTO COME RICHIESTO

    await req.user.save();

    return res.json({ 
      message: 'Ora sei un Autista Verificato!', 
      user: req.user 
    });
  })
);

// 2. RESET A PASSEGGERO (Nuova rotta per tornare indietro)
router.post(
  '/reset-mock',
  authenticate,
  asyncHandler(async (req, res) => {
    req.user.isVerified = false;
    req.user.role = 'passenger';
    req.user.identityStatus = 'unverified'; // O 'pending', come preferisci

    await req.user.save();

    return res.json({ 
      message: 'Reset effettuato: sei tornato Passeggero semplice.', 
      user: req.user 
    });
  })
);

// DELETE /auth/me - Elimina l'account corrente
router.delete(
  '/me',
  authenticate,
  asyncHandler(async (req, res) => {
    await anonymizeUserAccount(req.user, { reason: 'user_request' });

    return res.json({ message: 'Account anonimizzato con successo.' });
  })
);

export default router;
