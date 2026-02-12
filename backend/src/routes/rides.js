import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Message from '../models/Message.js';
import Ride from '../models/Ride.js';
import User from '../models/User.js';
import { authenticate, requireIdentityVerified } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendBookingCreatedEmails } from '../services/notifications.js';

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

// POST /rides/:id/book - Prenota un passaggio (COMPATIBILE CON IL TUO NUOVO SCHEMA)
router.post('/:id/book', authenticate, asyncHandler(async (req, res) => {
  const rideId = req.params.id;
  const userId = req.user._id;
  const seatsRequested = req.body.seats || 1;

  // 1. Recuperiamo la corsa per copiare i dati
  const ride = await Ride.findById(rideId);
  if (!ride) {
    res.status(404);
    throw new Error('Corsa non trovata');
  }

  // 2. Controlli di sicurezza standard
  if (ride.driverId.toString() === userId.toString()) {
    res.status(400);
    throw new Error('Non puoi prenotare il tuo stesso viaggio!');
  }
  if (ride.seats < seatsRequested) {
    res.status(400);
    throw new Error('Non ci sono abbastanza posti disponibili.');
  }

  // 3. Controlliamo se esiste già una prenotazione
  // Nota: usiamo 'ride' invece di 'rideId' perché nel tuo schema il campo si chiama 'ride'
  const existingBooking = await Booking.findOne({ ride: rideId, passengerId: userId });
  if (existingBooking) {
    res.status(400);
    throw new Error('Hai già prenotato questo viaggio.');
  }

  // 4. CREAZIONE PRENOTAZIONE (Qui sta la modifica importante!)
  // Dobbiamo copiare i dati dalla 'ride' trovata al nuovo 'booking'
  const booking = await Booking.create({
    ride: rideId,            // Riferimento alla corsa
    passengerId: userId,     // Chi prenota (dal token)
    driverId: ride.driverId, // <--- COPIATO DALLA CORSA
    
    // --- SNAPSHOT DEI DATI (Richiesti dal tuo schema) ---
    from: ride.from,         // <--- COPIATO
    to: ride.to,             // <--- COPIATO
    time: ride.time,         // <--- COPIATO
    price: ride.price,       // <--- COPIATO
    
    seats: seatsRequested,
    status: 'confirmed'      // O 'pending' se vuoi approvazione manuale
  });

  // 5. Aggiorna i posti nella Corsa
  ride.seats = ride.seats - seatsRequested;
  // Se usi l'array passengers dentro Ride, aggiungilo qui, altrimenti basta scalare i posti
  await ride.save();

  res.status(201).json({ message: 'Prenotazione confermata!', booking });
}));

// GET /rides - Ottieni tutte le corse (filtrate per data futura)
router.get('/', authenticate, asyncHandler(async (req, res) => {
  const { from, to, date } = req.query;
  
  let query = { 
    status: 'scheduled',
    // Mostriamo solo corse future (o di oggi)
    time: { $gte: new Date(new Date().setHours(0,0,0,0)) } 
  };

  if (from) query.from = new RegExp(from, 'i');
  if (to) query.to = new RegExp(to, 'i');
  if (date) {
    const searchDate = new Date(date);
    const nextDay = new Date(searchDate);
    nextDay.setDate(searchDate.getDate() + 1);
    query.time = { $gte: searchDate, $lt: nextDay };
  }

  // 1. Cerchiamo le corse
  // 2. .populate('driverId', 'name') -> MAGIA: Sostituisce l'ID con l'oggetto { _id, name }
  const rides = await Ride.find(query)
    .populate('driverId', 'name') 
    .sort({ time: 1 });

  // 3. Sistemiamo i dati per il frontend
  const formattedRides = rides.map(ride => {
    // Se ride.driver (stringa statica) è vuota, usiamo il nome preso dal populate
    const driverName = ride.driverId ? ride.driverId.name : (ride.driver || 'Autista sconosciuto');
    
    return {
      ...ride.toObject(),
      driver: driverName, // Ora il frontend riceverà sempre un nome
      driverId: ride.driverId?._id || ride.driverId // Assicuriamoci che l'ID rimanga
    };
  });

  res.json({ rides: formattedRides });
}));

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
