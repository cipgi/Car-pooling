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

export default router;
