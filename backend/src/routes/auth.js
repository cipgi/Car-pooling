import express from 'express';
import Session from '../models/Session.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import {
  createAccessToken,
  createRefreshToken,
  refreshExpirationDate,
} from '../utils/tokens.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

async function issueTokens(userId) {
  const accessToken = createAccessToken(userId);
  const refreshToken = createRefreshToken();

  await Session.create({
    user: userId,
    refreshToken,
    expiresAt: refreshExpirationDate(),
  });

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
  university: {
    label: 'Università',
    defaultProfile: {
      email: 'studente@unitn.example.com',
      name: 'Studente Uni',
      providerId: 'uni-mock-456',
    },
    validTokens: ['uni-demo-token', 'uni-faculty-token'],
  },
};

function buildMockProfile(provider, payload = {}) {
  const providerConfig = MOCK_PROVIDERS[provider];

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
    providerId: providerId || mockToken || providerConfig.defaultProfile.providerId,
    provider,
  };

  return { profile };
}

router.post(
  '/register',
  asyncHandler(async (req, res) => {
    const { email, password, name, role = 'passenger' } = req.body;

    if (!email || !password) {
      return res
        .status(400)
        .json({ message: 'Email e password sono obbligatorie' });
    }

    if (!['driver', 'passenger'].includes(role)) {
      return res.status(400).json({ message: 'Ruolo non valido' });
    }

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({ message: 'Utente già registrato' });
    }

    const user = await User.create({ email, password, name, role });
    const tokens = await issueTokens(user._id);

    return res.status(201).json({ user, ...tokens });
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

    if (session.expiresAt < new Date()) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Refresh token scaduto' });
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
  return res.json({ user: req.user });
});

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

    let user = await User.findOne({ email: profile.email });

    if (!user) {
      user = await User.create({
        email: profile.email,
        password: `mock-${provider}-${Date.now()}`,
        name: profile.name,
        role,
        provider,
        providerId: profile.providerId,
      });
    } else {
      if (!user.provider) {
        user.provider = provider;
      }
      if (!user.providerId) {
        user.providerId = profile.providerId;
      }
      if (!user.name && profile.name) {
        user.name = profile.name;
      }
      if (!user.role) {
        user.role = role;
      }
      await user.save();
    }

    const tokens = await issueTokens(user._id);

    return res.json({ user, ...tokens, provider });
  })
);

export default router;
