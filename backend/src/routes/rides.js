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
import { GOOGLE_PLACES_API_KEY } from '../config.js';
import { REVIEW_SCORING_POLICY } from '../services/reviewAggregates.js';

const router = express.Router();

const RIDE_RANKING_WEIGHTS = {
  routeCompatibility: 0.55,
  rating: 0.3,
  trust: 0.15,
};

const COLD_START_NEUTRAL_RATING_SCORE = 0.75;

function normalizeRating(rating) {
  if (typeof rating !== 'number') {
    return COLD_START_NEUTRAL_RATING_SCORE;
  }

  return Math.max(0, Math.min(1, (rating - 1) / 4));
}

function computeTermScore(rideValue, queryValue) {
  if (!queryValue) {
    return 1;
  }

  const normalizedRideValue = String(rideValue || '').toLowerCase();
  const normalizedQueryValue = String(queryValue || '').toLowerCase();

  if (!normalizedRideValue) {
    return 0;
  }

  if (normalizedRideValue === normalizedQueryValue) {
    return 1;
  }

  if (normalizedRideValue.startsWith(normalizedQueryValue)) {
    return 0.9;
  }

  if (normalizedRideValue.includes(normalizedQueryValue)) {
    return 0.75;
  }

  return 0;
}

function computeCompositeScore(ride, from, to) {
  const fromScore = computeTermScore(ride?.from?.name, from);
  const toScore = computeTermScore(ride?.to?.name, to);
  const routeCompatibility = (fromScore + toScore) / 2;

  const driver = ride?.driverId || {};
  const ratingCount = Number(driver.driverRatingCount || 0);
  const ratingScore = normalizeRating(driver.driverRatingAvg);
  const confidence = Math.min(1, ratingCount / REVIEW_SCORING_POLICY.TRUST_CONFIDENCE_REVIEWS);
  const coldStartSafeRating = COLD_START_NEUTRAL_RATING_SCORE * (1 - confidence) + ratingScore * confidence;
  const trustScore =
    typeof driver.driverTrustScore === 'number' ? Math.max(0, Math.min(1, driver.driverTrustScore)) : REVIEW_SCORING_POLICY.TRUST_NEUTRAL_SCORE;

  const score =
    routeCompatibility * RIDE_RANKING_WEIGHTS.routeCompatibility +
    coldStartSafeRating * RIDE_RANKING_WEIGHTS.rating +
    trustScore * RIDE_RANKING_WEIGHTS.trust;

  return {
    routeCompatibility: Number(routeCompatibility.toFixed(3)),
    rating: Number(coldStartSafeRating.toFixed(3)),
    trust: Number(trustScore.toFixed(3)),
    score: Number(score.toFixed(3)),
  };
}

const rideCreationSchema = Joi.object({
  // Ora accettiamo oggetti completi o campi separati
  fromName: Joi.string().required(),
  fromLat: Joi.number().required(),
  fromLng: Joi.number().required(),
  fromPlaceId: Joi.string().optional(),
  
  toName: Joi.string().required(),
  toLat: Joi.number().required(),
  toLng: Joi.number().required(),
  toPlaceId: Joi.string().optional(),

  time: Joi.date().iso().required(),
  seats: Joi.number().integer().min(1).required(),
  price: Joi.number().min(0).optional(), // Opzionale perché lo calcoliamo noi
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

const placesAutocompleteQuerySchema = Joi.object({
  input: Joi.string().trim().min(3).max(200).required(),
  language: Joi.string().trim().lowercase().length(2).default('it'),
  country: Joi.string().trim().uppercase().length(2).default('IT'),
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

async function calculateTripMetrics(fromName, toName, fromLat, fromLng, toLat, toLng, fromPlaceId, toPlaceId) {
  // Default generici in caso di errore
  let metrics = { price: 2.50, distanceValue: 10000, durationValue: 1200 };

  if (!GOOGLE_PLACES_API_KEY) return metrics;
  
  try {
    // Usiamo il Place ID se disponibile, altrimenti le coordinate
    let origin = fromPlaceId ? `place_id:${fromPlaceId}` : `${fromLat},${fromLng}`;
    let destination = toPlaceId ? `place_id:${toPlaceId}` : `${toLat},${toLng}`;
    
    const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin}&destination=${destination}&key=${GOOGLE_PLACES_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && data.routes && data.routes.length > 0) {
      const leg = data.routes[0].legs[0];
      const distanceMeters = leg.distance.value;
      const durationSeconds = leg.duration.value;
      
      // ALGORITMO PREZZO: €0.15 al km. Minimo fisso €1.00.
      const distanceKm = distanceMeters / 1000;
      let price = distanceKm * 0.15;
      price = Math.max(1.00, price);

      metrics = {
        price: parseFloat(price.toFixed(2)),
        distanceValue: distanceMeters,
        durationValue: durationSeconds
      };
    } else {
      console.error("Directions API non ha trovato percorsi:", data.status);
    }
  } catch (err) {
    console.error("Errore fetch Google Directions:", err);
  }

  return metrics;
}

// Funzione helper per scaricare le coordinate da un Place ID
async function fetchCoordinates(placeId) {
  if (!placeId || !GOOGLE_PLACES_API_KEY) return null;
  
  try {
    const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=geometry&key=${GOOGLE_PLACES_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();
    
    if (data.status === 'OK' && data.result?.geometry?.location) {
      return {
        lat: data.result.geometry.location.lat,
        lng: data.result.geometry.location.lng
      };
    }
  } catch (error) {
    console.error("Errore fetch dettagli place:", error);
  }
  return null;
}

router.post(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    let { 
      fromName, fromLat, fromLng, fromPlaceId, 
      toName, toLat, toLng, toPlaceId, 
      time, seats, price 
    } = req.body;

    // ... (Mantieni invariati i blocchi di RECUPERO COORDINATE 1, 2 e 3) ...

    if (!fromLat || !fromLng) { fromLat = 46.06748; fromLng = 11.12118; }
    if (!toLat || !toLng)     { toLat = 46.06642; toLng = 11.14966; }

    // --- MODIFICA QUI: Chiamata alla nuova funzione asincrona ---
    const metrics = await calculateTripMetrics(fromName, toName, fromLat, fromLng, toLat, toLng, fromPlaceId, toPlaceId); 
    const finalPrice = price || metrics.price;

    const ride = await Ride.create({
      driverId: req.user._id,
      driver: req.user.name,
      from: {
        name: fromName,
        placeId: fromPlaceId,
        geometry: { type: 'Point', coordinates: [fromLng, fromLat] } 
      },
      to: {
        name: toName,
        placeId: toPlaceId,
        geometry: { type: 'Point', coordinates: [toLng, toLat] }
      },
      // Usiamo i dati reali di Google!
      distanceValue: metrics.distanceValue,
      durationValue: metrics.durationValue,
      time,
      seats,
      price: finalPrice,
      status: 'scheduled',
    });

    return res.status(201).json({ message: 'Corsa creata', ride });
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


router.get('/', authenticate, asyncHandler(async (req, res) => {
  const { from, to, date } = req.query;
  
  let query = { 
    status: 'scheduled',
    time: { $gte: new Date(new Date().setHours(0,0,0,0)) } 
  };

  // Filtri di ricerca (GeoJSON friendly)
  if (from) query['from.name'] = new RegExp(from, 'i');
  if (to) query['to.name'] = new RegExp(to, 'i');
  
  if (date) {
    const searchDate = new Date(date);
    const nextDay = new Date(searchDate);
    nextDay.setDate(searchDate.getDate() + 1);
    query.time = { $gte: searchDate, $lt: nextDay };
  }

  const rides = await Ride.find(query)
    .populate('driverId', 'name role driverRatingAvg driverRatingCount driverTrustScore')
    .lean();

  const rankedRides = rides
    .map(ride => ({
      ...ride,
      ranking: computeCompositeScore(ride, from, to),
    }))
    .sort((a, b) => {
      if (b.ranking.score !== a.ranking.score) {
        return b.ranking.score - a.ranking.score;
      }
      return new Date(a.time).getTime() - new Date(b.time).getTime();
    })
    .map(ride => {
      const driverRatingCount = Number(ride?.driverId?.driverRatingCount || 0);
      const driverRatingVisible = driverRatingCount >= REVIEW_SCORING_POLICY.MIN_VISIBLE_REVIEW_COUNT;
      return {
        ...ride,
        driverId: ride.driverId
          ? {
              ...ride.driverId,
              driverRatingAvg: driverRatingVisible ? ride.driverId.driverRatingAvg : null,
            }
          : ride.driverId,
        ratingPolicy: {
          driverRatingVisible,
          minimumVisibleReviews: REVIEW_SCORING_POLICY.MIN_VISIBLE_REVIEW_COUNT,
        },
      };
    });

  // --- CORREZIONE QUI ---
  // Prima c'era "formattedRides" che non esisteva. 
  // Restituiamo direttamente "rides". Il frontend (App.js) sa già come gestirlo.
  res.json({ rides: rankedRides }); 
}));

router.get(
  '/places/autocomplete',
  authenticate,
  validate(placesAutocompleteQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    if (!GOOGLE_PLACES_API_KEY) {
      return res.status(503).json({ message: 'Autocomplete indirizzi non configurato sul server' });
    }

    const { input, language, country } = req.query;
    const params = new URLSearchParams({
      input,
      language,
      key: GOOGLE_PLACES_API_KEY,
      components: `country:${country.toLowerCase()}`,
      types: 'geocode',
    });

    const response = await fetch(`https://maps.googleapis.com/maps/api/place/autocomplete/json?${params.toString()}`);
    const payload = await response.json().catch(() => null);

    if (!response.ok) {
      return res.status(502).json({ message: 'Errore HTTP da Google Places' });
    }

    const status = payload?.status;
    if (status !== 'OK' && status !== 'ZERO_RESULTS') {
      const reason = payload?.error_message || status || 'UNKNOWN_ERROR';
      return res.status(502).json({ message: `Errore Google Places: ${reason}` });
    }

    const items = Array.isArray(payload?.predictions)
      ? payload.predictions.slice(0, 6).map(prediction => ({
          description: prediction?.description || '',
          placeId: prediction?.place_id || '',
          mainText: prediction?.structured_formatting?.main_text || prediction?.description || '',
          secondaryText: prediction?.structured_formatting?.secondary_text || '',
        }))
      : [];

    return res.json({ items });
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
