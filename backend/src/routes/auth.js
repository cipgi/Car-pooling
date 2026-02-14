import crypto from 'crypto';
import express from 'express';
import Joi from 'joi';
import jwt from 'jsonwebtoken';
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
import DriverVerificationRequest from '../models/DriverVerificationRequest.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import {
  createAccessToken,
  createRefreshToken,
  createSessionId,
  idleExpirationDate,
  refreshExpirationDate,
} from '../utils/tokens.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { encryptBinary } from '../utils/crypto.js';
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
const UNITN_EMAIL_DOMAINS = ['@unitn.it', '@studenti.unitn.it'];
const publicProfileParamsSchema = Joi.object({
  userId: Joi.string().trim().hex().length(24).required(),
});
const updateProfileSchema = Joi.object({
  bio: Joi.string().trim().max(2000).allow('').default(''),
  musicGenres: Joi.array().items(Joi.string().trim().max(60)).max(12).default([]),
  talkativeness: Joi.string().valid('Socievole', 'Tranquillo', '').default(''),
  petsAllowed: Joi.boolean().default(true),
  studyPathType: Joi.string().trim().max(80).allow('').default(''),
  studyCourseName: Joi.string().trim().max(200).allow('').default(''),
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

function toPublicProfile(user) {
  if (!user) {
    return null;
  }

  return {
    id: user._id?.toString(),
    name: user.name || 'Utente',
    role: user.role || 'passenger',
    verification: {
      identityStatus: user.identityStatus || 'unverified',
      identityProvider: user.identityProvider || null,
      identityVerifiedAt: user.identityVerifiedAt || null,
    },
    profile: {
      bio: user.bio || '',
      musicGenres: Array.isArray(user.musicGenres) ? user.musicGenres : [],
      talkativeness: user.talkativeness || '',
      petsAllowed: typeof user.petsAllowed === 'boolean' ? user.petsAllowed : true,
      studyPathType: user.studyPathType || '',
      studyCourseName: user.studyCourseName || '',
    },
    stats: {
      rating: user.driverRatingAvg || null,
      ratingCount: Number(user.driverRatingCount || 0),
      trustScore: Number(user.driverTrustScore || 0),
      co2SavedKg: Number(user.co2SavedKg || 0),
    },
  };
}

function resolveDriverVerificationOperatorEmail() {
  const configuredEmail = process.env.DRIVER_VERIFICATION_OPERATOR_EMAIL;
  if (configuredEmail && configuredEmail.trim()) {
    return configuredEmail.trim();
  }
  return 'trentingo.unitn@gmail.com';
}

function sanitizeFileName(value) {
  if (!value) {
    return 'document';
  }
  return String(value).replace(/[^a-zA-Z0-9._-]/g, '_');
}

function parseBase64Payload(rawValue) {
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

function hasPdfSignature(buffer) {
  return buffer.length >= 5 && buffer.subarray(0, 5).toString('utf8') === '%PDF-';
}

function hasPngSignature(buffer) {
  if (buffer.length < 8) {
    return false;
  }
  const expected = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  return expected.every((value, index) => buffer[index] === value);
}

function hasJpegSignature(buffer) {
  return (
    buffer.length >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  );
}

function matchesMimeSignature(mimeType, buffer) {
  if (mimeType === 'application/pdf') {
    return hasPdfSignature(buffer);
  }
  if (mimeType === 'image/png') {
    return hasPngSignature(buffer);
  }
  if (mimeType === 'image/jpeg') {
    return hasJpegSignature(buffer);
  }
  return false;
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
      filename: `${kind}-${sanitizeFileName(originalFileName)}`,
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
  const allowedDomain = UNITN_EMAIL_DOMAINS.some((domain) =>
    normalizedEmail.endsWith(domain)
  );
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

router.patch(
  '/me/profile',
  authenticate,
  validate(updateProfileSchema),
  asyncHandler(async (req, res) => {
    const {
      bio,
      musicGenres,
      talkativeness,
      petsAllowed,
      studyPathType,
      studyCourseName,
    } = req.body;

    req.user.bio = bio;
    req.user.musicGenres = musicGenres;
    req.user.talkativeness = talkativeness;
    req.user.petsAllowed = petsAllowed;
    req.user.studyPathType = studyPathType;
    req.user.studyCourseName = studyCourseName;
    await req.user.save();

    return res.json({
      message: 'Profilo aggiornato',
      user: req.user.toJSON(),
      publicProfile: toPublicProfile(req.user),
    });
  })
);

router.get(
  '/users/:userId/public-profile',
  authenticate,
  validate(publicProfileParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const profileUser = await User.findById(req.params.userId)
      .select(
        '_id role name identityStatus identityProvider identityVerifiedAt bio musicGenres talkativeness petsAllowed studyPathType studyCourseName driverRatingAvg driverRatingCount driverTrustScore co2SavedKg'
      );

    if (!profileUser) {
      return res.status(404).json({ message: 'Utente non trovato' });
    }

    return res.json({ profile: toPublicProfile(profileUser) });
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
    const userId = req.user?._id;

    if (!userId) {
      return res.status(400).json({ message: 'Utente non valido' });
    }

    const [{ deletedCount }] = await Promise.all([
      User.deleteOne({ _id: userId }),
      Session.deleteMany({ user: userId }),
      RewardTransaction.deleteMany({ user: userId }),
    ]);

    if (!deletedCount) {
      return res.status(404).json({ message: 'Utente non trovato' });
    }

    return res.status(200).json({ message: 'Account eliminato con successo' });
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
    // Mongoose permette di eliminare il documento direttamente dall'istanza
    await req.user.deleteOne();
    
    // Opzionale: Qui potresti cancellare anche prenotazioni/messaggi collegati
    // Ma per un tool di dev va bene così

    return res.json({ message: 'Account eliminato con successo.' });
  })
);

export default router;
