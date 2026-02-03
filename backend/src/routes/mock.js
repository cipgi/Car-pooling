import express from 'express';
import { randomUUID } from 'crypto';

const router = express.Router();

const users = new Map();
const defaultUser = {
  _id: 'mock-user-1',
  name: 'Utente Demo',
  email: 'demo@carpooling.test',
  role: 'passenger',
  identityStatus: 'verified',
  identityProvider: 'unitn',
  identityVerifiedAt: new Date().toISOString(),
  verification: {
    emailVerifiedAt: new Date().toISOString(),
    identityStatus: 'verified',
    identityProvider: 'unitn',
    identityVerifiedAt: new Date().toISOString(),
  },
  gdpr: {
    termsAcceptedAt: new Date().toISOString(),
    privacyAcceptedAt: new Date().toISOString(),
    dataExportRequestedAt: null,
    dataExportedAt: null,
    deletionRequestedAt: null,
    deletionScheduledFor: null,
    deletionProcessedAt: null,
    lifecyclePolicy: 'standard',
    retentionUntil: null,
    lastReviewedAt: new Date().toISOString(),
  },
  stats: {
    co2SavedKg: 12.5,
    travelPoints: 240,
    level: 'Silver',
    trips: 8,
    rating: 4.7,
  },
  preferences: ['Musica: Rock/Indie', 'Chiacchierone', 'Animali ammessi'],
};
users.set(defaultUser._id, { ...defaultUser, token: 'mock-access-token' });

const rides = [
  {
    id: 'ride-1',
    from: 'Trento Centro',
    to: 'Povo - Polo Ferrari',
    time: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
    duration: '25 min',
    driver: 'Luca R.',
    driverId: 'driver-1',
    rating: 4.9,
    seatsLeft: 2,
    price: '€3.50',
    status: 'scheduled',
  },
  {
    id: 'ride-2',
    from: 'Rovereto',
    to: 'Trento',
    time: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
    duration: '35 min',
    driver: 'Giulia F.',
    driverId: 'driver-2',
    rating: 4.8,
    seatsLeft: 3,
    price: '€4.00',
    status: 'scheduled',
  },
];

const bookings = [
  {
    id: 'booking-1',
    ride: 'ride-1',
    rideId: 'ride-1',
    from: 'Trento Centro',
    to: 'Povo - Polo Ferrari',
    time: rides[0].time,
    seats: 1,
    price: 3.5,
    status: 'confirmed',
    driver: rides[0].driver,
    driverId: rides[0].driverId,
    passengerId: defaultUser._id,
  },
];

const rideMessages = {
  'ride-1': [
    {
      id: 'msg-1',
      ride: 'ride-1',
      sender: { id: rides[0].driverId, name: rides[0].driver },
      text: 'Ciao! Parto tra circa 20 minuti, confermi il punto di incontro?',
      timestamp: new Date().toISOString(),
    },
  ],
};

function mockAuth(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.replace('Bearer ', '');

  const user = Array.from(users.values()).find((entry) => entry.token === token);

  if (!user) {
    return res.status(401).json({ message: 'Token mock non valido' });
  }

  req.user = user;
  next();
}

function createMockUser({ provider, email, name, role }) {
  const token = `mock-token-${provider}`;
  const existingUser =
    Array.from(users.values()).find((entry) => entry.email === email) ||
    users.get(defaultUser._id);

  const user = {
    ...existingUser,
    _id: existingUser?._id || randomUUID(),
    email: email || existingUser?.email || defaultUser.email,
    name: name || existingUser?.name || defaultUser.name,
    role: role || existingUser?.role || defaultUser.role,
    token,
  };

  users.set(user._id, user);
  return { user, accessToken: token };
}

router.post('/auth/mock/:provider', (req, res) => {
  const { provider } = req.params;
  const { email, name, role = 'passenger' } = req.body;

  const payload = createMockUser({ provider, email, name, role });
  return res.json(payload);
});

router.get('/auth/oauth/:provider', (req, res) => {
  const { provider } = req.params;
  const { redirectUri } = req.query;

  if (!redirectUri) {
    return res.status(400).json({ message: 'redirectUri mancante' });
  }

  let redirectUrl;
  try {
    redirectUrl = new URL(redirectUri);
  } catch (error) {
    return res.status(400).json({ message: 'redirectUri non valida' });
  }

  const payload = createMockUser({ provider, role: 'passenger' });
  redirectUrl.searchParams.set('accessToken', payload.accessToken);
  redirectUrl.searchParams.set('provider', provider);

  return res.redirect(redirectUrl.toString());
});

router.get('/auth/me', mockAuth, (req, res) => {
  return res.json({
    user: req.user,
    verification: req.user.verification || null,
    gdpr: req.user.gdpr || null,
  });
});

router.get('/rides', mockAuth, (_req, res) => {
  return res.json({ rides });
});

router.post('/rides', mockAuth, (req, res) => {
  const { from = 'Trento', to = 'Povo', time = new Date().toISOString(), seats = 3 } = req.body || {};
  const ride = {
    id: randomUUID(),
    from,
    to,
    time,
    duration: '30 min',
    driver: req.user.name || 'Autista Mock',
    driverId: req.user._id,
    rating: 4.8,
    seatsLeft: seats,
    price: '€3.00',
    status: 'scheduled',
  };

  rides.unshift(ride);

  return res.status(201).json(ride);
});

router.post('/rides/:rideId/book', mockAuth, (req, res) => {
  const { rideId } = req.params;
  const ride = rides.find((item) => item.id === rideId);

  if (!ride) {
    return res.status(404).json({ message: 'Corsa non trovata' });
  }

  const booking = {
    id: randomUUID(),
    ride: rideId,
    rideId,
    from: ride.from,
    to: ride.to,
    time: ride.time,
    seats: req.body?.seats || 1,
    price: Number((ride.price || '€3.50').toString().replace(/[^0-9.]/g, '')) || 3.5,
    status: 'pending',
    driver: ride.driver,
    driverId: ride.driverId,
    passengerId: req.user._id,
  };

  bookings.unshift(booking);
  ride.seatsLeft = Math.max((ride.seatsLeft || 0) - (booking.seats || 1), 0);

  return res.status(201).json(booking);
});

router.get('/bookings/mine', mockAuth, (req, res) => {
  const myBookings = bookings.filter((booking) => booking.passengerId === req.user._id);
  return res.json({ bookings: myBookings });
});

router.get('/rides/:rideId/messages', mockAuth, (req, res) => {
  const { rideId } = req.params;
  const { bookingId } = req.query;
  const messages = rideMessages[rideId] || [];

  if (bookingId) {
    return res.json(messages.filter((message) => message.bookingId === bookingId));
  }

  return res.json(messages);
});

router.post('/rides/:rideId/messages', mockAuth, (req, res) => {
  const { rideId } = req.params;
  const { text, bookingId } = req.body || {};

  if (!text) {
    return res.status(400).json({ message: 'Testo del messaggio obbligatorio' });
  }

  const message = {
    id: randomUUID(),
    ride: rideId,
    bookingId,
    sender: { id: req.user._id, name: req.user.name || req.user.email },
    text,
    timestamp: new Date().toISOString(),
  };

  rideMessages[rideId] = rideMessages[rideId] || [];
  rideMessages[rideId].push(message);

  return res.status(201).json(message);
});

export default router;
