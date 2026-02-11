import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Message from '../models/Message.js';
import Ride from '../models/Ride.js';
import { authenticate, requireIdentityVerified } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

const rideCreationSchema = Joi.object({
  from: Joi.string().trim().required(),
  to: Joi.string().trim().required(),
  time: Joi.date().iso().required(),
  seats: Joi.number().integer().min(1).required(),
  price: Joi.number().min(0).required(),
  status: Joi.string().valid('scheduled', 'cancelled', 'completed').default('scheduled'),
});

const rideQuerySchema = Joi.object({
  from: Joi.string().trim(),
  to: Joi.string().trim(),
  date: Joi.date().iso(),
});

const bookingSchema = Joi.object({
  seats: Joi.number().integer().min(1).default(1),
});

const messageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
  bookingId: Joi.string().hex().length(24),
});

const messageQuerySchema = Joi.object({
  bookingId: Joi.string().hex().length(24),
});

async function ensureRideParticipant(rideId, userId) {
  const ride = await Ride.findById(rideId);

  if (!ride) {
    return { ride: null, allowed: false };
  }

  const isDriver = ride.driverId.toString() === userId.toString();

  if (isDriver) {
    return { ride, allowed: true };
  }

  const booking = await Booking.findOne({
    ride: ride._id,
    passengerId: userId,
    status: { $ne: 'cancelled' },
  });

  return { ride, allowed: Boolean(booking) };
}

// Funzione Mock per calcolare prezzo e durata (in futuro userà Google Maps API)
const calculateTripMetrics = (from, to) => {
  const f = from.toLowerCase();
  const t = to.toLowerCase();
  
  // Simulazione distanze note
  if ((f.includes('trento') && t.includes('povo')) || (f.includes('povo') && t.includes('trento'))) {
    return { price: 1.50, duration: '15 min', distance: 5 };
  }
  if ((f.includes('trento') && t.includes('rovereto')) || (f.includes('rovereto') && t.includes('trento'))) {
    return { price: 4.00, duration: '25 min', distance: 25 };
  }
  
  // Default generico
  return { price: 2.50, duration: '20 min', distance: 10 };
};

router.post(
  '/',
  authenticate,            // OBBLIGATORIO: Decifra il token e crea req.user
  // requireIdentityVerified, // Scommenta se vuoi testare il blocco per non verificati
  // requireRole('driver'),   // Scommenta se vuoi testare il blocco per chi non è driver
  asyncHandler(async (req, res) => {
    
    // 1. Calcola metriche stimate (prezzo/durata)
    const metrics = calculateTripMetrics(req.body.from, req.body.to);

    // 2. Determina il prezzo finale
    // Se l'utente ha messo un prezzo usa quello, altrimenti usa quello calcolato
    const finalPrice = req.body.price ? req.body.price : metrics.price;

    // 3. Crea la corsa nel DB
    const ride = await Ride.create({
      driverId: req.user._id,    // L'ID viene dal token (sicuro)
      driver: req.user.name,     // <--- AGGIUNGI QUESTO! Serve per mostrare il nome nelle card
      
      from: req.body.from,
      to: req.body.to,
      time: req.body.time,       // Assicurati sia formato ISO (YYYY-MM-DDTHH:mm:ss)
      seats: req.body.seats,
      
      price: finalPrice,
      duration: metrics.duration,
      status: 'scheduled',
    });

    return res.status(201).json({ message: 'Corsa creata con successo', ride });
  })
);

router.get(
  '/',
  validate(rideQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { from, to, date } = req.query;
    const filter = { status: 'scheduled' };

    if (from) {
      filter.from = new RegExp(`^${from}$`, 'i');
    }

    if (to) {
      filter.to = new RegExp(`^${to}$`, 'i');
    }

    if (date) {
      const target = new Date(date);
      const startOfDay = new Date(target);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(target);
      endOfDay.setHours(23, 59, 59, 999);
      filter.time = { $gte: startOfDay, $lte: endOfDay };
    }

    const rides = await Ride.find(filter).sort({ time: 1 });

    return res.json(rides);
  })
);

router.post(
  '/:rideId/book',
  authenticate,
  requireIdentityVerified,
  requireRole('passenger'),
  validate(bookingSchema),
  asyncHandler(async (req, res) => {
    const ride = await Ride.findById(req.params.rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non è disponibile per prenotazioni' });
    }

    if (ride.driverId.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'Il conducente non può prenotare la propria corsa' });
    }

    const existingBooking = await Booking.findOne({
      ride: ride._id,
      passengerId: req.user._id,
      status: { $ne: 'cancelled' },
    });

    if (existingBooking) {
      return res.status(409).json({ message: 'Prenotazione già esistente per questa corsa' });
    }

    if (req.body.seats > ride.availableSeats()) {
      return res.status(400).json({ message: 'Posti insufficienti' });
    }

    const booking = await Booking.create({
      ride: ride._id,
      passengerId: req.user._id,
      driverId: ride.driverId,
      from: ride.from,
      to: ride.to,
      time: ride.time,
      seats: req.body.seats,
      price: ride.price * req.body.seats,
      status: 'pending',
    });

    return res.status(201).json(booking);
  })
);

router.get(
  '/:rideId/messages',
  authenticate,
  validate(messageQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const { bookingId } = req.query;

    const { ride, allowed } = await ensureRideParticipant(rideId, req.user._id);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a leggere i messaggi di questa corsa' });
    }

    const filter = { ride: ride._id };

    if (bookingId) {
      filter.booking = bookingId;
    }

    const messages = await Message.find(filter)
      .sort({ timestamp: 1 })
      .populate('sender', 'name email');

    return res.json(messages);
  })
);

router.post(
  '/:rideId/messages',
  authenticate,
  validate(messageSchema),
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const { text, bookingId } = req.body;

    const { ride, allowed } = await ensureRideParticipant(rideId, req.user._id);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a inviare messaggi per questa corsa' });
    }

    let booking = null;

    if (bookingId) {
      booking = await Booking.findOne({ _id: bookingId, ride: ride._id });

      if (!booking) {
        return res.status(400).json({ message: 'Prenotazione non valida per questa corsa' });
      }
    }

    const message = await Message.create({
      ride: ride._id,
      booking: booking?._id,
      sender: req.user._id,
      text,
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'name email');

    return res.status(201).json(populated);
  })
);

// POST /rides/request-notification
// Salva una richiesta di notifica se non ci sono corse disponibili
router.post(
  '/request-notification',
  authenticate,
  asyncHandler(async (req, res) => {
    const { from, to, date } = req.body;
    
    // QUI ANDREBBE SALVATO NEL DB (Tabella 'RideAlerts')
    // Per ora simuliamo il successo e stampiamo in console
    console.log(`[NOTIFICA] L'utente ${req.user.name} vuole notifiche per: ${from} -> ${to} il ${date}`);

    return res.status(201).json({ 
      message: 'Notifica attivata! Ti avviseremo appena sarà disponibile un passaggio.' 
    });
  })
);

export default router;
