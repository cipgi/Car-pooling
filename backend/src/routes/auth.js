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
  JWT_SECRET,
} from '../config.js';
import Session from '../models/Session.js';
import User from '../models/User.js';
import RewardTransaction from '../models/RewardTransaction.js';
import { authenticate } from '../middleware/auth.js';
import {
  createAccessToken,
  createRefreshToken,
  createSessionId,
  idleExpirationDate,
  refreshExpirationDate,
} from '../utils/tokens.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  sendProfileThanksEmail,
  sendWelcomeEmail,
} from '../services/notifications.js';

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

  const allowedDomains = ['@unitn.it', '@studenti.unitn.it'];
  const normalizedEmail = effectiveEmail.toLowerCase();
  const allowedDomain = allowedDomains.some((domain) =>
    normalizedEmail.endsWith(domain)
  );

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

router.get('/me', authenticate, (req, res) => {
  const user = req.user.toJSON();
  return res.json({ user, verification: user.verification, gdpr: user.gdpr });
});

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
