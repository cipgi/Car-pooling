import crypto from 'crypto';
import express from 'express';
import jwt from 'jsonwebtoken';
import {
  OAUTH_GOOGLE_CLIENT_ID,
  OAUTH_GOOGLE_CLIENT_SECRET,
  OAUTH_REDIRECT_URI,
  OAUTH_UNITN_CLIENT_ID,
  OAUTH_UNITN_CLIENT_SECRET,
  OAUTH_UNITN_ISSUER,
  EMAIL_VERIFICATION_TTL_HOURS,
  JWT_SECRET,
} from '../config.js';
import Session from '../models/Session.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import {
  createAccessToken,
  createRefreshToken,
  createSessionId,
  idleExpirationDate,
  refreshExpirationDate,
} from '../utils/tokens.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { hashToken } from '../utils/crypto.js';
import { sendVerificationEmail } from '../utils/email.js';

const router = express.Router();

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

const MOCK_PROVIDERS = {
  google: {
    label: 'Google',
    defaultProfile: {
      email: 'utente.google@example.com',
      name: 'Utente Google',
      providerId: 'google-mock-123',
    },
    validTokens: ['google-demo-token', 'google-preview-token'],
  },
  unitn: {
    label: 'Università',
    defaultProfile: {
      email: 'studente@unitn.example.com',
      name: 'Studente Uni',
      providerId: 'uni-mock-456',
      universityId: 'unitn-98765',
      unitnId: 'unitn-98765',
      eduPersonPrincipalName: 'studente@unitn.example.com',
    },
    validTokens: ['uni-demo-token', 'uni-faculty-token'],
  },
};

function buildMockProfile(provider, payload = {}) {
  const providerKey = provider === 'university' ? 'unitn' : provider;
  const providerConfig = MOCK_PROVIDERS[providerKey];

  if (!providerConfig) {
    return { error: 'Provider non supportato' };
  }

  const { mockToken, email, name, providerId } = payload;

  if (mockToken && !providerConfig.validTokens.includes(mockToken)) {
    return { error: `Token mock ${providerConfig.label} non valido` };
  }

  const profile = {
    email: email || providerConfig.defaultProfile.email,
    name: name || providerConfig.defaultProfile.name,
    providerId:
      providerId || mockToken || providerConfig.defaultProfile.providerId,
    provider: providerKey,
    universityId: providerConfig.defaultProfile.universityId,
    unitnId: providerConfig.defaultProfile.unitnId,
    eduPersonPrincipalName: providerConfig.defaultProfile.eduPersonPrincipalName,
  };

  return { profile };
}

router.get(
  '/oauth/:provider',
  asyncHandler(async (req, res) => {
    const { provider } = req.params;
    const { role = 'passenger' } = req.query;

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
    const state = createOauthState({ provider, role, nonce });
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

    if (req.query.state !== state) {
      return res.status(400).json({ message: 'State non valida' });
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
      return res.status(401).json({ message: 'Token OAuth non valido' });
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

    try {
      user = await resolveUserFromProfile(provider, profile, role);
    } catch (error) {
      if (error.message === 'provider_id_mancante') {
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
      throw error;
    }
    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens, provider });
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
    `${config.issuer.replace(/\\/$/, '')}/.well-known/openid-configuration`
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
    user = await User.create({
      email: profile.email,
      password: `oauth-${provider}-${Date.now()}`,
      name: profile.name,
      role,
      provider,
      providerId,
      universityId,
      unitnId,
      eduPersonPrincipalName,
      emailVerifiedAt: new Date(),
    });
    return user;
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

  await user.save();
  return user;
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const {
      email,
      password,
      name,
      role = 'passenger',
      termsAcceptedAt,
      privacyAcceptedAt,
    } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: 'Email e password sono obbligatorie' });
    }

    if (!termsAcceptedAt || !privacyAcceptedAt) {
      return res.status(400).json({
        message: 'È necessario accettare termini e informativa privacy',
      });
    }

    if (!['driver', 'passenger'].includes(role)) {
      return res.status(400).json({ message: 'Ruolo non valido' });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({ message: 'Utente già registrato' });
    }

    const termsDate = new Date(termsAcceptedAt);
    const privacyDate = new Date(privacyAcceptedAt);

    if (Number.isNaN(termsDate.getTime()) || Number.isNaN(privacyDate.getTime())) {
      return res
        .status(400)
        .json({ message: 'Data di consenso non valida' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    const verificationTokenHash = hashToken(rawToken);
    const verificationExpiresAt = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000
    );

    const user = await User.create({
      email,
      password,
      name,
      role,
      verificationTokenHash,
      verificationExpiresAt,
      gdprAudit: {
        consents: {
          termsAcceptedAt: termsDate,
          privacyAcceptedAt: privacyDate,
          ipAddress: req.ip,
          userAgent: req.get('user-agent'),
        },
        lifecyclePolicy: {
          policyName: 'standard',
          lastReviewedAt: new Date(),
        },
      },
    });

    await sendVerificationEmail({ to: email, name, token: rawToken });
    const tokens = await issueTokens(user._id);

    return res.status(201).json({ user, ...tokens, verificationRequired: true });
  })
);

router.post(
  '/login',
  asyncHandler(async (req, res) => {
    const { email, password } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: 'Email e password sono obbligatorie' });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(401).json({ message: 'Credenziali non valide' });
    }

    const isValid = await user.comparePassword(password);

    if (!isValid) {
      return res.status(401).json({ message: 'Credenziali non valide' });
    }

    if (user.provider === 'local' && !user.emailVerifiedAt) {
      return res.status(403).json({ message: 'Account non verificato' });
    }

    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens });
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

    if (user.provider === 'local' && !user.emailVerifiedAt) {
      await Session.deleteOne({ _id: session._id });
      return res.status(403).json({ message: 'Account non verificato' });
    }

    await Session.deleteOne({ _id: session._id });

    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens });
  })
);

router.get('/me', authenticate, (req, res) => {
  const user = req.user.toJSON();
  return res.json({ user, verification: user.verification, gdpr: user.gdpr });
});

async function verifyEmailToken(token) {
  if (!token) {
    return { error: 'Token di verifica mancante' };
  }

  const tokenHash = hashToken(token);
  const user = await User.findOne({ verificationTokenHash: tokenHash });

  if (!user) {
    return { error: 'Token di verifica non valido' };
  }

  if (user.emailVerifiedAt) {
    return { error: 'Email già verificata' };
  }

  if (!user.verificationExpiresAt || user.verificationExpiresAt < new Date()) {
    return { error: 'Token di verifica scaduto', expired: true };
  }

  user.emailVerifiedAt = new Date();
  user.verificationTokenHash = undefined;
  user.verificationExpiresAt = undefined;
  await user.save();

  return { user };
}

router.post(
  '/verify-email',
  asyncHandler(async (req, res) => {
    const { token } = req.body;
    const { user, error, expired } = await verifyEmailToken(token);

    if (error) {
      return res
        .status(expired ? 410 : 400)
        .json({ message: error });
    }

    return res.json({ message: 'Email verificata con successo', user });
  })
);

router.post(
  '/resend-verification',
  asyncHandler(async (req, res) => {
    const { email } = req.body;

    if (!email) {
      return res.status(400).json({ message: 'Email mancante' });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return res.status(200).json({
        message: 'Se l’account esiste riceverai un’email di verifica',
      });
    }

    if (user.emailVerifiedAt) {
      return res.status(400).json({ message: 'Email già verificata' });
    }

    const rawToken = crypto.randomBytes(32).toString('hex');
    user.verificationTokenHash = hashToken(rawToken);
    user.verificationExpiresAt = new Date(
      Date.now() + EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000
    );
    await user.save();

    await sendVerificationEmail({
      to: user.email,
      name: user.name,
      token: rawToken,
    });

    return res.status(200).json({
      message: 'Email di verifica inviata',
    });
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
  '/mock/:provider',
  asyncHandler(async (req, res) => {
    const { provider } = req.params;
    const { role = 'passenger' } = req.body;

    if (!['driver', 'passenger'].includes(role)) {
      return res.status(400).json({ message: 'Ruolo non valido' });
    }

    const { profile, error } = buildMockProfile(provider, req.body);

    if (error) {
      return res.status(400).json({ message: error });
    }

    const resolvedProvider = profile.provider;
    let user = await User.findOne({ email: profile.email });

    if (!user) {
      user = await User.create({
        email: profile.email,
        password: `mock-${provider}-${Date.now()}`,
        name: profile.name,
        role,
        provider: resolvedProvider,
        providerId: profile.providerId,
        universityId: profile.universityId,
        unitnId: profile.unitnId,
        eduPersonPrincipalName: profile.eduPersonPrincipalName,
        emailVerifiedAt: new Date(),
      });
    } else {
      if (!user.provider || user.provider === 'local') {
        user.provider = resolvedProvider;
      }
      if (!user.providerId) {
        user.providerId = profile.providerId;
      }
      if (!user.universityId && profile.universityId) {
        user.universityId = profile.universityId;
      }
      if (!user.unitnId && profile.unitnId) {
        user.unitnId = profile.unitnId;
      }
      if (!user.eduPersonPrincipalName && profile.eduPersonPrincipalName) {
        user.eduPersonPrincipalName = profile.eduPersonPrincipalName;
      }
      if (!user.name && profile.name) {
        user.name = profile.name;
      }
      if (!user.role) {
        user.role = role;
      }
      if (!user.emailVerifiedAt) {
        user.emailVerifiedAt = new Date();
        user.verificationTokenHash = undefined;
        user.verificationExpiresAt = undefined;
      }
      await user.save();
    }

    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens, provider });
  })
);

export default router;
