import Session from '../models/Session.js';
import User from '../models/User.js';
import { decodeAccessToken, idleExpirationDate } from '../utils/tokens.js';

export async function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ message: 'Token mancante o non valido' });
  }

  const token = authHeader.replace('Bearer ', '');

  try {
    const payload = decodeAccessToken(token);
    if (!payload.sid) {
      return res.status(401).json({ message: 'Sessione non valida' });
    }

    const session = await Session.findOne({
      sid: payload.sid,
      user: payload.sub,
    });

    if (!session) {
      return res.status(401).json({ message: 'Sessione non valida' });
    }

    const now = new Date();

    if (session.expiresAt < now) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Sessione scaduta' });
    }

    if (session.idleExpiresAt && session.idleExpiresAt < now) {
      await Session.deleteOne({ _id: session._id });
      return res.status(401).json({ message: 'Sessione inattiva scaduta' });
    }

    const user = await User.findById(payload.sub);

    if (!user) {
      return res.status(401).json({ message: 'Utente non trovato' });
    }

    if (user.provider === 'local' && !user.emailVerifiedAt) {
      return res.status(403).json({ message: 'Account non verificato' });
    }

    session.lastSeenAt = now;
    session.idleExpiresAt = idleExpirationDate(now);
    await session.save();

    req.user = user;
    req.session = session;
    return next();
  } catch (error) {
    return res.status(401).json({ message: 'Token non valido' });
  }
}

export function requireIdentityVerified(req, res, next) {
  console.log(req.user)
  console.log(req.user.identityStatus)
  if (!req.user || req.user.identityStatus !== 'verified') {
    return res.status(403).json({ message: 'Verifica identità richiesta' });
  }

  return next();
}
