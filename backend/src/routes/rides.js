import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Message from '../models/Message.js';
import RequestedTrip from '../models/RequestedTrip.js';
import Ride from '../models/Ride.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { decryptField } from '../utils/crypto.js';
import {
  sendBookingCreatedEmails,
  sendRequestedTripMatchEmail,
  sendRideCancelledEmailToPassenger,
  sendRideUpdatedEmailToPassenger,
} from '../services/notifications.js';
import { GOOGLE_PLACES_API_KEY } from '../config.js';
import { REVIEW_SCORING_POLICY } from '../services/reviewAggregates.js';

const router = express.Router();

function attachDecryptedName(target, encryptedKey = 'nameEncrypted', outputKey = 'name') {
  if (!target || typeof target !== 'object') {
    return target;
  }
  const decrypted = decryptField(target[encryptedKey]);
  if (decrypted) {
    target[outputKey] = decrypted;
  }
  delete target[encryptedKey];
  return target;
}

async function notifyPassengerJoinedRide({ ride, booking, senderId, passengerName }) {
  if (!ride?._id || !senderId) {
    return;
  }
  const safeName = String(passengerName || '').trim();
  const label = safeName || 'Un passeggero';
  await Message.create({
    ride: ride._id,
    booking: null,
    channel: 'group',
    sender: senderId,
    type: 'system',
    text: `${label} si è aggiunto al viaggio.`,
    metadata: {
      event: 'passenger_joined',
      rideId: ride._id,
      bookingId: booking?._id || booking?.id || null,
      passengerName: safeName || null,
    },
    timestamp: new Date(),
  });
}

const RIDE_RANKING_WEIGHTS = {
  routeCompatibility: 0.55,
  rating: 0.3,
  trust: 0.15,
};

const COLD_START_NEUTRAL_RATING_SCORE = 0.75;
const DEFAULT_LUGGAGE_SURCHARGE_EUR = 1.5;
const DEFAULT_LUGGAGE_SURCHARGE_DRIVER_EUR = 1;
const DEFAULT_LUGGAGE_SURCHARGE_SERVICE_FEE_EUR = 0.5;
const DEFAULT_FUEL_COST_PER_KM_EUR = 0.18;
const DEFAULT_TOLL_COST_PER_MOTORWAY_KM_EUR = 0.09;
const DEFAULT_TOLL_FIXED_ACCESS_EUR = 1;
const DEFAULT_SERVICE_FEE_MIN_PER_TRIP_EUR = 1;
const DEFAULT_MOTORWAY_DISTANCE_SHARE = 0.72;
const REWARD_POINTS_PER_100_KM = 250;
const CO2_SAVED_PER_KM_KG = 0.12;
const CHAT_WRITE_WINDOW_MS = 3 * 60 * 60 * 1000;
const FALLBACK_FROM_COORDS = { lat: 46.06748, lng: 11.12118 };
const FALLBACK_TO_COORDS = { lat: 46.06642, lng: 11.14966 };
const RIDE_CHANGE_LOCK_HOURS = 2;

const rideCreationSchema = Joi.object({
  fromName: Joi.string().trim().required(),
  fromLat: Joi.number().allow(null),
  fromLng: Joi.number().allow(null),
  fromPlaceId: Joi.string().allow(''),

  toName: Joi.string().trim().required(),
  toLat: Joi.number().allow(null),
  toLng: Joi.number().allow(null),
  toPlaceId: Joi.string().allow(''),

  time: Joi.date().iso().required(),
  seats: Joi.number().integer().min(1).required(),
  luggage: Joi.number().integer().min(0).default(0),
  fuelCost: Joi.number().min(0).optional(),
  tollCost: Joi.number().min(0).optional(),
  stops: Joi.forbidden(),
  intermediateStops: Joi.forbidden(),
});

const rideUpdateSchema = Joi.object({
  fromName: Joi.string().trim(),
  fromLat: Joi.number().allow(null),
  fromLng: Joi.number().allow(null),
  fromPlaceId: Joi.string().allow(''),

  toName: Joi.string().trim(),
  toLat: Joi.number().allow(null),
  toLng: Joi.number().allow(null),
  toPlaceId: Joi.string().allow(''),

  time: Joi.date().iso(),
  seats: Joi.number().integer().min(1),
  luggage: Joi.number().integer().min(0),
  fuelCost: Joi.number().min(0).optional(),
  tollCost: Joi.number().min(0).optional(),
  stops: Joi.forbidden(),
  intermediateStops: Joi.forbidden(),
}).min(1);

const rideQuerySchema = Joi.object({
  from: Joi.string().trim(),
  to: Joi.string().trim(),
  date: Joi.date().iso(),
  seats: Joi.number().integer().min(1),
  luggage: Joi.number().integer().min(0),
});

const requestNotificationSchema = Joi.object({
  from: Joi.string().trim().required(),
  to: Joi.string().trim().required(),
  date: Joi.date().iso().required(),
  fromPlaceId: Joi.string().trim().allow(''),
  toPlaceId: Joi.string().trim().allow(''),
  seats: Joi.number().integer().min(1).default(1),
  luggage: Joi.number().integer().min(0).default(0),
});

const bookingSchema = Joi.object({
  seats: Joi.number().integer().min(1).default(1),
  luggage: Joi.number().integer().min(0).default(0),
  specialRequest: Joi.string().trim().allow('').max(500).default(''),
});

const messageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
  bookingId: Joi.string().hex().length(24),
  channel: Joi.string().valid('group', 'private').optional(),
});

const messageQuerySchema = Joi.object({
  bookingId: Joi.string().hex().length(24),
  channel: Joi.string().valid('group', 'private').optional(),
});

const rideActionParamsSchema = Joi.object({
  rideId: Joi.string().hex().length(24).required(),
});

const placesAutocompleteQuerySchema = Joi.object({
  input: Joi.string().trim().min(3).max(200).required(),
  language: Joi.string().trim().lowercase().length(2).default('it'),
  country: Joi.string().trim().uppercase().length(2).default('IT'),
});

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

function roundCurrency(value) {
  const normalized = Number(value || 0);
  return Math.max(0, Number(normalized.toFixed(2)));
}

function escapeRegExp(value) {
  return String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeLocationText(value) {
  return String(value || '').trim().toLowerCase();
}

function isStreetLikeToken(token) {
  const normalized = normalizeLocationText(token);
  return normalized.startsWith('via ')
    || normalized.startsWith('viale ')
    || normalized.startsWith('piazza ')
    || normalized.startsWith('corso ')
    || normalized.startsWith('strada ')
    || normalized.startsWith('vicolo ')
    || normalized.startsWith('largo ');
}

function isAdministrativeToken(rawToken) {
  const token = String(rawToken || '').trim();
  const normalized = token.toLowerCase();
  if (!normalized) {
    return true;
  }
  if (normalized === 'italia' || normalized === 'italy') {
    return true;
  }
  return /^[A-Z]{2}$/.test(token);
}

function extractCityToken(value) {
  const raw = String(value || '').trim();
  if (!raw) {
    return '';
  }

  const chunks = raw.split(',').map(chunk => chunk.trim()).filter(Boolean);
  if (!chunks.length) {
    return normalizeLocationText(raw);
  }

  if (chunks.length >= 2 && isStreetLikeToken(chunks[0])) {
    return normalizeLocationText(chunks[1]);
  }

  for (const chunk of chunks) {
    if (isAdministrativeToken(chunk)) {
      continue;
    }
    return normalizeLocationText(chunk);
  }

  return normalizeLocationText(chunks[0]);
}

function toRadians(value) {
  return (Number(value || 0) * Math.PI) / 180;
}

function haversineDistanceMeters(fromLat, fromLng, toLat, toLng) {
  const earthRadiusMeters = 6371000;
  const dLat = toRadians(toLat - fromLat);
  const dLng = toRadians(toLng - fromLng);
  const lat1 = toRadians(fromLat);
  const lat2 = toRadians(toLat);

  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.max(0, earthRadiusMeters * c);
}

function estimateTollCost(distanceKm, motorwayDistanceKm = 0) {
  if (!Number.isFinite(distanceKm) || distanceKm <= 25) {
    return 0;
  }

  const fallbackMotorwayKm = distanceKm * DEFAULT_MOTORWAY_DISTANCE_SHARE;
  const effectiveMotorwayKm = motorwayDistanceKm > 0 ? motorwayDistanceKm : fallbackMotorwayKm;
  const tollCost = (effectiveMotorwayKm * DEFAULT_TOLL_COST_PER_MOTORWAY_KM_EUR) + DEFAULT_TOLL_FIXED_ACCESS_EUR;
  return roundCurrency(tollCost);
}

function isLikelyMotorwayStep(step = {}) {
  const text = `${step?.html_instructions || ''} ${step?.maneuver || ''} ${step?.travel_mode || ''}`.toLowerCase();
  return text.includes('autostrada')
    || text.includes('motorway')
    || text.includes('toll')
    || /\\ba\\d{1,2}\\b/.test(text);
}

function sanitizePlaceId(placeId) {
  if (!placeId) {
    return undefined;
  }

  const normalized = String(placeId).trim();
  return normalized.length ? normalized : undefined;
}

function computeRidePricing({ distanceMeters, motorwayDistanceMeters = 0, seats, fuelCost, tollCost }) {
  const distanceKm = Math.max(0, Number(distanceMeters || 0) / 1000);
  const motorwayDistanceKm = Math.max(0, Number(motorwayDistanceMeters || 0) / 1000);
  const estimatedFuelCost = distanceKm * DEFAULT_FUEL_COST_PER_KM_EUR;
  const resolvedFuelCost = typeof fuelCost === 'number' ? fuelCost : estimatedFuelCost;
  const resolvedTollCost = typeof tollCost === 'number'
    ? tollCost
    : estimateTollCost(distanceKm, motorwayDistanceKm);

  const baseTripCost = roundCurrency(resolvedFuelCost + resolvedTollCost);
  const serviceFeeRate = distanceKm > 40 ? 0.3 : 0.2;
  const splitPeopleCount = Math.max(1, Number(seats || 0) + 1);
  const variableServiceFeeAmount = roundCurrency(baseTripCost * serviceFeeRate);
  const minimumServiceFeeAmount = roundCurrency(DEFAULT_SERVICE_FEE_MIN_PER_TRIP_EUR);
  const serviceFeeAmount = Math.max(variableServiceFeeAmount, minimumServiceFeeAmount);
  const grossTripCost = roundCurrency(baseTripCost + serviceFeeAmount);
  const pricePerPerson = roundCurrency(grossTripCost / splitPeopleCount);

  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    motorwayDistanceKm: Number(motorwayDistanceKm.toFixed(2)),
    fuelCost: roundCurrency(resolvedFuelCost),
    tollCost: roundCurrency(resolvedTollCost),
    baseTripCost,
    serviceFeeRate,
    serviceFeeAmount,
    minimumServiceFeeAmount,
    grossTripCost,
    splitPeopleCount,
    pricePerPerson,
  };
}

function computeBookingPricing({ ride, seats, luggage, specialRequestSurcharge = 0 }) {
  const seatUnitPrice = roundCurrency(ride?.price || 0);
  const baseAmount = roundCurrency(seatUnitPrice * seats);
  const luggageSurchargeUnitPrice = DEFAULT_LUGGAGE_SURCHARGE_EUR;
  const luggageSurchargeAmount = roundCurrency(luggageSurchargeUnitPrice * luggage);
  const luggageSurchargeDriverAmount = roundCurrency(DEFAULT_LUGGAGE_SURCHARGE_DRIVER_EUR * luggage);
  const luggageSurchargeServiceFeeAmount = roundCurrency(DEFAULT_LUGGAGE_SURCHARGE_SERVICE_FEE_EUR * luggage);
  const specialRequestSurchargeAmount = roundCurrency(specialRequestSurcharge);
  const totalAmount = roundCurrency(baseAmount + luggageSurchargeAmount + specialRequestSurchargeAmount);

  return {
    seatUnitPrice,
    baseAmount,
    luggageSurchargeUnitPrice,
    luggageSurchargeAmount,
    luggageSurchargeDriverAmount,
    luggageSurchargeServiceFeeAmount,
    specialRequestSurchargeAmount,
    totalAmount,
  };
}

function isChatWriteWindowOpen(ride, now = new Date()) {
  const status = String(ride?.status || '').toLowerCase();
  if (status !== 'completed') {
    return true;
  }

  const completedAt = ride?.completedAt || ride?.time;
  const completedAtMs = completedAt ? new Date(completedAt).getTime() : NaN;
  if (Number.isNaN(completedAtMs)) {
    return false;
  }

  return now.getTime() <= completedAtMs + CHAT_WRITE_WINDOW_MS;
}

function getRideDistanceKm(ride) {
  const fromPricing = Number(ride?.pricing?.distanceKm || 0);
  if (Number.isFinite(fromPricing) && fromPricing > 0) {
    return fromPricing;
  }
  return Math.max(0, Number(ride?.distanceValue || 0) / 1000);
}

function computeCompletionMetrics(ride) {
  const distanceKm = getRideDistanceKm(ride);
  const awardedPoints = Math.floor(distanceKm / 100) * REWARD_POINTS_PER_100_KM;
  const co2SavedKg = Number((distanceKm * CO2_SAVED_PER_KM_KG).toFixed(2));
  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    awardedPoints: Math.max(0, awardedPoints),
    co2SavedKg: Math.max(0, co2SavedKg),
  };
}

async function settleRideCompletionRewards(ride) {
  if (!ride) {
    return { awarded: false, points: 0, co2SavedKg: 0 };
  }

  if (ride.rewardsSettledAt) {
    return {
      awarded: false,
      points: Number(ride.rewardsAwardedPoints || 0),
      co2SavedKg: Number(ride.co2SavedKg || 0),
    };
  }

  const metrics = computeCompletionMetrics(ride);
  const confirmedBookings = await Booking.find({
    ride: ride._id,
    status: 'confirmed',
  }).select('passengerId');

  const participantIds = new Set([
    ride.driverId?.toString(),
    ...confirmedBookings.map(booking => booking.passengerId?.toString()),
  ].filter(Boolean));

  if (participantIds.size && (metrics.awardedPoints > 0 || metrics.co2SavedKg > 0)) {
    await User.updateMany(
      { _id: { $in: [...participantIds] } },
      {
        $inc: {
          rewardBalance: metrics.awardedPoints,
          rewardLifetimePoints: metrics.awardedPoints,
          co2SavedKg: metrics.co2SavedKg,
        },
      }
    );
  }

  ride.rewardsSettledAt = new Date();
  ride.rewardsAwardedPoints = metrics.awardedPoints;
  ride.co2SavedKg = metrics.co2SavedKg;
  await ride.save();

  return {
    awarded: true,
    points: metrics.awardedPoints,
    co2SavedKg: metrics.co2SavedKg,
  };
}

function buildPublicBaseUrl(req) {
  const fromEnv = process.env.PUBLIC_APP_URL || process.env.EXPO_PUBLIC_API_URL || '';
  if (fromEnv) {
    return fromEnv.replace(/\/$/, '');
  }

  const forwardedProto = req.headers['x-forwarded-proto'];
  const protocol = forwardedProto ? String(forwardedProto).split(',')[0].trim() : req.protocol;
  const host = req.get('host');

  if (!host) {
    return '';
  }

  return `${protocol}://${host}`;
}

function buildRideShareLink(req, rideId) {
  const baseUrl = buildPublicBaseUrl(req);
  const path = `/rides/public/${rideId}`;

  return baseUrl ? `${baseUrl}${path}` : path;
}

function buildGoogleMapsDirectionsUrl({ origin, destination, originPlaceId, destinationPlaceId }) {
  const params = new URLSearchParams({
    api: '1',
    origin: origin || '',
    destination: destination || '',
  });

  if (originPlaceId) {
    params.set('origin_place_id', originPlaceId);
  }

  if (destinationPlaceId) {
    params.set('destination_place_id', destinationPlaceId);
  }

  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

function normalizeRouteName(value) {
  return String(value || '').trim().toLowerCase();
}

function getDayBounds(dateValue) {
  const date = new Date(dateValue);
  const start = new Date(date);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { start, end };
}

function requestMatchesRide(request, ride) {
  if (!request || !ride) {
    return false;
  }

  const requestFromCity = normalizeRouteName(request?.from?.city) || extractCityToken(request?.from?.name);
  const requestToCity = normalizeRouteName(request?.to?.city) || extractCityToken(request?.to?.name);
  const rideFromCity = extractCityToken(ride?.from?.name);
  const rideToCity = extractCityToken(ride?.to?.name);

  const fromMatches = requestFromCity && rideFromCity
    ? requestFromCity === rideFromCity
    : normalizeRouteName(request?.from?.name) === normalizeRouteName(ride?.from?.name);

  const toMatches = requestToCity && rideToCity
    ? requestToCity === rideToCity
    : normalizeRouteName(request?.to?.name) === normalizeRouteName(ride?.to?.name);

  const seatsNeeded = Number(request?.seats || 1);
  const luggageNeeded = Number(request?.luggage || 0);
  const seatsAvailable = Number(ride?.seats || 0);
  const luggageAvailable = Number(ride?.luggage || 0);

  return fromMatches
    && toMatches
    && seatsAvailable >= seatsNeeded
    && luggageAvailable >= luggageNeeded;
}

async function notifyMatchingRequestedTrips(ride) {
  if (!ride || ride.status !== 'scheduled') {
    return;
  }

  const { start, end } = getDayBounds(ride.time);
  const candidateRequests = await RequestedTrip.find({
    status: 'active',
    date: { $gte: start, $lt: end },
  }).populate('userId', 'nameEncrypted email');

  if (!candidateRequests.length) {
    return;
  }

  await Promise.all(candidateRequests.map(async (request) => {
    if (!requestMatchesRide(request, ride)) {
      return;
    }

    const alreadyNotified = request.notifiedRideIds.some(
      notifiedRideId => notifiedRideId?.toString() === ride._id.toString()
    );
    if (alreadyNotified) {
      return;
    }

    if (!request.userId?.email) {
      request.notifiedRideIds.push(ride._id);
      request.lastNotifiedAt = new Date();
      request.status = 'matched';
      await request.save();
      return;
    }

    try {
      await sendRequestedTripMatchEmail({
        requestedTrip: request,
        ride,
        requester: request.userId,
      });
      request.notifiedRideIds.push(ride._id);
      request.lastNotifiedAt = new Date();
      request.status = 'matched';
      await request.save();
    } catch (error) {
      console.error('Invio email match viaggio richiesto fallito', {
        requestedTripId: request._id.toString(),
        rideId: ride._id.toString(),
        error: error.message,
      });
    }
  }));
}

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
  });

  return { ride, allowed: Boolean(booking) };
}

async function syncCompletedRides() {
  return null;
}


function getRemainingHoursBeforeRide(rideTime) {
  return (new Date(rideTime).getTime() - Date.now()) / (1000 * 60 * 60);
}

function hasRideChangeWindowExpired(rideTime) {
  return getRemainingHoursBeforeRide(rideTime) < RIDE_CHANGE_LOCK_HOURS;
}

function bookingIsActive(booking) {
  return String(booking?.status || '').toLowerCase() !== 'cancelled';
}

async function calculateTripMetrics(fromLat, fromLng, toLat, toLng, fromPlaceId, toPlaceId) {
  const haversineMeters = haversineDistanceMeters(fromLat, fromLng, toLat, toLng);
  let metrics = {
    distanceValue: Math.max(1000, Math.round(haversineMeters)),
    durationValue: Math.max(600, Math.round((haversineMeters / 1000) / 70 * 3600)),
    motorwayDistanceValue: Math.round(Math.max(1000, haversineMeters) * DEFAULT_MOTORWAY_DISTANCE_SHARE),
  };

  if (!GOOGLE_PLACES_API_KEY) {
    return metrics;
  }

  try {
    const origin = fromPlaceId ? `place_id:${fromPlaceId}` : `${fromLat},${fromLng}`;
    const destination = toPlaceId ? `place_id:${toPlaceId}` : `${toLat},${toLng}`;

    const url = `https://maps.googleapis.com/maps/api/directions/json?origin=${origin}&destination=${destination}&key=${GOOGLE_PLACES_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && data.routes && data.routes.length > 0) {
      const leg = data.routes[0].legs[0];
      const steps = Array.isArray(leg?.steps) ? leg.steps : [];
      const motorwayDistanceValue = steps.reduce((sum, step) => {
        if (!isLikelyMotorwayStep(step)) {
          return sum;
        }
        return sum + Number(step?.distance?.value || 0);
      }, 0);

      metrics = {
        distanceValue: Number(leg.distance?.value || 0),
        durationValue: Number(leg.duration?.value || 0),
        motorwayDistanceValue: Number(motorwayDistanceValue || 0),
      };
    }
  } catch (err) {
    console.error('Errore fetch Google Directions:', err);
  }

  return metrics;
}

async function fetchCoordinates(placeId) {
  if (!placeId || !GOOGLE_PLACES_API_KEY) {
    return null;
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/place/details/json?place_id=${placeId}&fields=geometry&key=${GOOGLE_PLACES_API_KEY}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && data.result?.geometry?.location) {
      return {
        lat: Number(data.result.geometry.location.lat),
        lng: Number(data.result.geometry.location.lng),
      };
    }
  } catch (error) {
    console.error('Errore fetch dettagli place:', error);
  }

  return null;
}

function normalizeCoordinatePair(lat, lng) {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return null;
  }

  const normalizedLat = Number(lat);
  const normalizedLng = Number(lng);

  if (!Number.isFinite(normalizedLat) || !Number.isFinite(normalizedLng)) {
    return null;
  }

  if (normalizedLat < -90 || normalizedLat > 90 || normalizedLng < -180 || normalizedLng > 180) {
    return null;
  }

  return { lat: normalizedLat, lng: normalizedLng };
}

async function fetchCoordinatesByAddress(address) {
  const normalizedAddress = String(address || '').trim();
  if (!normalizedAddress || !GOOGLE_PLACES_API_KEY) {
    return null;
  }

  try {
    const params = new URLSearchParams({
      address: normalizedAddress,
      key: GOOGLE_PLACES_API_KEY,
    });
    const url = `https://maps.googleapis.com/maps/api/geocode/json?${params.toString()}`;
    const response = await fetch(url);
    const data = await response.json();

    if (data.status === 'OK' && Array.isArray(data.results) && data.results[0]?.geometry?.location) {
      return {
        lat: Number(data.results[0].geometry.location.lat),
        lng: Number(data.results[0].geometry.location.lng),
      };
    }
  } catch (error) {
    console.error('Errore geocoding indirizzo:', error);
  }

  return null;
}

async function resolveCoordinates(lat, lng, placeId, address, fallback) {
  const directCoordinates = normalizeCoordinatePair(lat, lng);
  if (directCoordinates) {
    return directCoordinates;
  }

  const fromGoogle = await fetchCoordinates(placeId);
  if (fromGoogle) {
    return fromGoogle;
  }

  const fromAddress = await fetchCoordinatesByAddress(address);
  if (fromAddress) {
    return fromAddress;
  }

  return fallback;
}

router.post(
  '/',
  authenticate,
  validate(rideCreationSchema),
  asyncHandler(async (req, res) => {
    const {
      fromName,
      fromLat,
      fromLng,
      fromPlaceId,
      toName,
      toLat,
      toLng,
      toPlaceId,
      time,
      seats,
      luggage,
      fuelCost,
      tollCost,
    } = req.body;

    const cleanFromPlaceId = sanitizePlaceId(fromPlaceId);
    const cleanToPlaceId = sanitizePlaceId(toPlaceId);

    const originCoords = await resolveCoordinates(fromLat, fromLng, cleanFromPlaceId, fromName, FALLBACK_FROM_COORDS);
    const destinationCoords = await resolveCoordinates(toLat, toLng, cleanToPlaceId, toName, FALLBACK_TO_COORDS);

    const metrics = await calculateTripMetrics(
      originCoords.lat,
      originCoords.lng,
      destinationCoords.lat,
      destinationCoords.lng,
      cleanFromPlaceId,
      cleanToPlaceId,
    );

    const tripPricing = computeRidePricing({
      distanceMeters: metrics.distanceValue,
      motorwayDistanceMeters: metrics.motorwayDistanceValue,
      seats,
      fuelCost,
      tollCost,
    });

    const ride = await Ride.create({
      driverId: req.user._id,
      driver: req.user.name,
      from: {
        name: fromName,
        placeId: cleanFromPlaceId,
        geometry: { type: 'Point', coordinates: [originCoords.lng, originCoords.lat] },
      },
      to: {
        name: toName,
        placeId: cleanToPlaceId,
        geometry: { type: 'Point', coordinates: [destinationCoords.lng, destinationCoords.lat] },
      },
      distanceValue: metrics.distanceValue,
      durationValue: metrics.durationValue,
      time,
      seats,
      luggage,
      price: tripPricing.pricePerPerson,
      pricing: {
        distanceKm: tripPricing.distanceKm,
        fuelCost: tripPricing.fuelCost,
        tollCost: tripPricing.tollCost,
        baseTripCost: tripPricing.baseTripCost,
        serviceFeeRate: tripPricing.serviceFeeRate,
        serviceFeeAmount: tripPricing.serviceFeeAmount,
        grossTripCost: tripPricing.grossTripCost,
        splitPeopleCount: tripPricing.splitPeopleCount,
        pricePerPerson: tripPricing.pricePerPerson,
        minimumServiceFeeAmount: tripPricing.minimumServiceFeeAmount,
      },
      status: 'scheduled',
    });

    ride.shareLink = buildRideShareLink(req, ride._id.toString());
    await ride.save();

    void notifyMatchingRequestedTrips(ride).catch((error) => {
      console.error('Errore notifica viaggi richiesti', {
        rideId: ride._id.toString(),
        error: error.message,
      });
    });

    return res.status(201).json({
      message: 'Corsa creata',
      ride,
      pricing: ride.pricing,
    });
  })
);

router.get(
  '/public/:rideId',
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const ride = await Ride.findById(req.params.rideId)
      .populate('driverId', 'nameEncrypted role driverRatingAvg driverRatingCount driverTrustScore')
      .lean();

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    const mapsUrl = buildGoogleMapsDirectionsUrl({
      origin: ride?.from?.name,
      destination: ride?.to?.name,
      originPlaceId: ride?.from?.placeId,
      destinationPlaceId: ride?.to?.placeId,
    });

    return res.json({
      ride: {
        ...ride,
        driverId: ride.driverId ? attachDecryptedName({ ...ride.driverId }) : ride.driverId,
        mapsUrl,
      },
    });
  })
);

router.get(
  '/:rideId',
  authenticate,
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const ride = await Ride.findById(req.params.rideId)
      .populate('driverId', 'nameEncrypted role driverRatingAvg driverRatingCount driverTrustScore')
      .lean();

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    return res.json({
      ride: {
        ...ride,
        driverId: ride.driverId ? attachDecryptedName({ ...ride.driverId }) : ride.driverId,
      },
    });
  })
);


router.patch(
  '/:id',
  authenticate,
  validate(rideUpdateSchema),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Non autorizzato a modificare questa corsa' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'Solo le corse pianificate possono essere modificate' });
    }

    if (hasRideChangeWindowExpired(ride.time)) {
      return res.status(400).json({
        message: `La corsa puo essere modificata solo fino a ${RIDE_CHANGE_LOCK_HOURS} ore prima della partenza.`,
      });
    }

    const bookings = await Booking.find({ ride: ride._id });
    const activeBookings = bookings.filter(bookingIsActive);
    const bookedSeats = ride.passengers.reduce((sum, passenger) => sum + Number(passenger?.seats || 0), 0);
    const bookedLuggage = ride.passengers.reduce((sum, passenger) => sum + Number(passenger?.luggage || 0), 0);

    if (typeof req.body.seats === 'number' && req.body.seats < bookedSeats) {
      return res.status(400).json({
        message: `Impossibile impostare meno di ${bookedSeats} posti: gia occupati dalle prenotazioni confermate.`,
      });
    }

    if (typeof req.body.luggage === 'number' && req.body.luggage < bookedLuggage) {
      return res.status(400).json({
        message: `Impossibile impostare meno di ${bookedLuggage} valigie: gia occupate dalle prenotazioni confermate.`,
      });
    }

    const fromName = req.body.fromName ?? ride.from.name;
    const toName = req.body.toName ?? ride.to.name;
    const fromPlaceId = sanitizePlaceId(req.body.fromPlaceId ?? ride.from.placeId);
    const toPlaceId = sanitizePlaceId(req.body.toPlaceId ?? ride.to.placeId);

    const [currFromLng, currFromLat] = Array.isArray(ride?.from?.geometry?.coordinates)
      ? ride.from.geometry.coordinates
      : [FALLBACK_FROM_COORDS.lng, FALLBACK_FROM_COORDS.lat];
    const [currToLng, currToLat] = Array.isArray(ride?.to?.geometry?.coordinates)
      ? ride.to.geometry.coordinates
      : [FALLBACK_TO_COORDS.lng, FALLBACK_TO_COORDS.lat];

    const originCoords = await resolveCoordinates(
      req.body.fromLat ?? currFromLat,
      req.body.fromLng ?? currFromLng,
      fromPlaceId,
      fromName,
      FALLBACK_FROM_COORDS,
    );
    const destinationCoords = await resolveCoordinates(
      req.body.toLat ?? currToLat,
      req.body.toLng ?? currToLng,
      toPlaceId,
      toName,
      FALLBACK_TO_COORDS,
    );

    const totalSeats = typeof req.body.seats === 'number' ? req.body.seats : ride.seats + bookedSeats;
    const totalLuggage = typeof req.body.luggage === 'number' ? req.body.luggage : ride.luggage + bookedLuggage;

    const metrics = await calculateTripMetrics(
      originCoords.lat,
      originCoords.lng,
      destinationCoords.lat,
      destinationCoords.lng,
      fromPlaceId,
      toPlaceId,
    );

    const tripPricing = computeRidePricing({
      distanceMeters: metrics.distanceValue,
      motorwayDistanceMeters: metrics.motorwayDistanceValue,
      seats: totalSeats,
      fuelCost: req.body.fuelCost,
      tollCost: req.body.tollCost,
    });

    const rideBefore = {
      from: { name: ride.from.name },
      to: { name: ride.to.name },
      time: ride.time,
    };

    ride.from = {
      name: fromName,
      placeId: fromPlaceId,
      geometry: { type: 'Point', coordinates: [originCoords.lng, originCoords.lat] },
    };
    ride.to = {
      name: toName,
      placeId: toPlaceId,
      geometry: { type: 'Point', coordinates: [destinationCoords.lng, destinationCoords.lat] },
    };
    ride.time = req.body.time ?? ride.time;
    ride.distanceValue = metrics.distanceValue;
    ride.durationValue = metrics.durationValue;
    ride.price = tripPricing.pricePerPerson;
    ride.pricing = {
      distanceKm: tripPricing.distanceKm,
      fuelCost: tripPricing.fuelCost,
      tollCost: tripPricing.tollCost,
      baseTripCost: tripPricing.baseTripCost,
      serviceFeeRate: tripPricing.serviceFeeRate,
      serviceFeeAmount: tripPricing.serviceFeeAmount,
      grossTripCost: tripPricing.grossTripCost,
      splitPeopleCount: tripPricing.splitPeopleCount,
      pricePerPerson: tripPricing.pricePerPerson,
      minimumServiceFeeAmount: tripPricing.minimumServiceFeeAmount,
    };
    ride.seats = totalSeats - bookedSeats;
    ride.luggage = totalLuggage - bookedLuggage;

    await ride.save();

    await Booking.updateMany(
      {
        ride: ride._id,
        status: { $ne: 'cancelled' },
      },
      {
        $set: {
          from: ride.from,
          to: ride.to,
          time: ride.time,
        },
      }
    );

    const passengers = await User.find({
      _id: { $in: activeBookings.map(booking => booking.passengerId) },
    }).select('name email');

    await Promise.all(passengers.map((passenger) => sendRideUpdatedEmailToPassenger({
      passenger,
      rideBefore,
      rideAfter: {
        from: ride.from,
        to: ride.to,
        time: ride.time,
      },
    }).catch((error) => {
      console.error('Invio email modifica tratta fallito', {
        rideId: ride._id.toString(),
        passengerId: passenger._id.toString(),
        error: error.message,
      });
    })));

    return res.json({
      message: 'Corsa modificata con successo',
      ride,
      pricing: ride.pricing,
    });
  })
);

router.delete(
  '/:id',
  authenticate,
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const ride = await Ride.findById(req.params.id);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Non autorizzato a cancellare questa corsa' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'Solo le corse pianificate possono essere cancellate' });
    }

    if (hasRideChangeWindowExpired(ride.time)) {
      return res.status(400).json({
        message: `La corsa puo essere cancellata solo fino a ${RIDE_CHANGE_LOCK_HOURS} ore prima della partenza.`,
      });
    }

    const activeBookings = await Booking.find({
      ride: ride._id,
      status: { $ne: 'cancelled' },
    });

    ride.status = 'cancelled';
    ride.seats = 0;
    ride.luggage = 0;
    await ride.save();

    await Booking.updateMany(
      {
        ride: ride._id,
        status: { $ne: 'cancelled' },
      },
      {
        $set: { status: 'cancelled' },
      }
    );

    const passengers = await User.find({
      _id: { $in: activeBookings.map(booking => booking.passengerId) },
    }).select('name email');

    await Promise.all(passengers.map((passenger) => sendRideCancelledEmailToPassenger({
      passenger,
      ride,
    }).catch((error) => {
      console.error('Invio email cancellazione tratta fallito', {
        rideId: ride._id.toString(),
        passengerId: passenger._id.toString(),
        error: error.message,
      });
    })));

    return res.json({ message: 'Corsa cancellata con successo' });
  })
);

router.post(
  '/:id/book',
  authenticate,
  validate(bookingSchema),
  asyncHandler(async (req, res) => {
    const rideId = req.params.id;
    const userId = req.user._id;
    const seatsRequested = Number(req.body.seats || 1);
    const luggageRequested = Number(req.body.luggage || 0);
    const specialRequest = String(req.body.specialRequest || '').trim();

    const ride = await Ride.findById(rideId);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.status !== 'scheduled' || new Date(ride.time).getTime() <= Date.now()) {
      if (new Date(ride.time).getTime() <= Date.now() && ride.status === 'scheduled') {
        ride.status = 'completed';
        await ride.save();
      }
      return res.status(400).json({ message: 'Questa corsa non e disponibile per la prenotazione.' });
    }

    if (ride.driverId.toString() === userId.toString()) {
      return res.status(400).json({ message: 'Non puoi prenotare il tuo stesso viaggio.' });
    }

    if (ride.seats < seatsRequested) {
      return res.status(400).json({ message: 'Non ci sono abbastanza posti disponibili.' });
    }

    if (ride.luggage < luggageRequested) {
      return res.status(400).json({ message: 'Non c\'e abbastanza spazio valigie disponibile.' });
    }

    const existingBooking = await Booking.findOne({
      ride: rideId,
      passengerId: userId,
      status: { $ne: 'cancelled' },
    });

    if (existingBooking) {
      return res.status(400).json({ message: 'Hai gia prenotato questo viaggio.' });
    }

    const pricing = computeBookingPricing({
      ride,
      seats: seatsRequested,
      luggage: luggageRequested,
      specialRequestSurcharge: 0,
    });

    const hasSpecialRequest = Boolean(specialRequest);
    const booking = await Booking.create({
      ride: rideId,
      passengerId: userId,
      driverId: ride.driverId,
      from: ride.from,
      to: ride.to,
      time: ride.time,
      price: pricing.totalAmount,
      pricing,
      seats: seatsRequested,
      luggage: luggageRequested,
      status: hasSpecialRequest ? 'pending_special_request' : 'confirmed',
      specialRequest: hasSpecialRequest
        ? {
            text: specialRequest,
            status: 'pending_driver_review',
          }
        : {
            text: '',
            status: 'none',
          },
    });

    if (!hasSpecialRequest) {
      ride.seats = Math.max(0, ride.seats - seatsRequested);
      ride.luggage = Math.max(0, ride.luggage - luggageRequested);
      ride.passengers.push({
        passenger: userId,
        seats: seatsRequested,
        luggage: luggageRequested,
        booking: booking._id,
      });
      await ride.save();
    } else {
      await Message.create({
        ride: ride._id,
        booking: booking._id,
        channel: 'private',
        sender: userId,
        text: `Richiesta speciale: ${specialRequest}`,
        type: 'special_request_notification',
        metadata: {
          bookingId: booking._id,
          seats: seatsRequested,
          luggage: luggageRequested,
          specialRequest,
          status: 'pending_driver_review',
        },
        timestamp: new Date(),
      });
    }

    const [passenger, driver] = await Promise.all([
      User.findById(userId).select('nameEncrypted email'),
      User.findById(ride.driverId).select('nameEncrypted email'),
    ]);

    if (!hasSpecialRequest) {
      await notifyPassengerJoinedRide({
        ride,
        booking,
        senderId: userId,
        passengerName: passenger?.name || '',
      });
    }

    void sendBookingCreatedEmails({
      booking,
      ride: {
        ...ride.toObject(),
        from: ride?.from?.name || '-',
        to: ride?.to?.name || '-',
      },
      passenger,
      driver,
    }).catch((error) => {
      console.error('Invio email creazione prenotazione fallito', {
        bookingId: booking._id.toString(),
        error: error.message,
      });
    });

    if (hasSpecialRequest) {
      return res.status(201).json({
        message: 'Richiesta inviata al driver. Attendi risposta in chat prima del pagamento.',
        booking,
      });
    }

    return res.status(201).json({ message: 'Prenotazione confermata!', booking });
  })
);

router.get(
  '/',
  authenticate,
  validate(rideQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const { from, to, date, seats, luggage } = req.query;

    const now = new Date();
    const hasSearchFilters = Boolean(from || to || date || typeof seats === 'number' || typeof luggage === 'number');
    const query = hasSearchFilters
      ? {
          status: 'scheduled',
          time: { $gte: now },
        }
      : {
          $or: [
            {
              status: 'scheduled',
              time: { $gte: now },
            },
            {
              driverId: req.user._id,
            },
          ],
        };

    if (from) {
      const fromCity = extractCityToken(from) || normalizeLocationText(from);
      query['from.name'] = new RegExp(escapeRegExp(fromCity), 'i');
    }

    if (to) {
      const toCity = extractCityToken(to) || normalizeLocationText(to);
      query['to.name'] = new RegExp(escapeRegExp(toCity), 'i');
    }

    if (typeof seats === 'number') {
      query.seats = { $gte: seats };
    }

    if (typeof luggage === 'number') {
      query.luggage = { $gte: luggage };
    }

    if (date) {
      const searchDate = new Date(date);
      const nextDay = new Date(searchDate);
      nextDay.setDate(searchDate.getDate() + 1);
      query.time = { $gte: new Date(Math.max(searchDate.getTime(), now.getTime())), $lt: nextDay };
    }

    const rides = await Ride.find(query)
      .populate('driverId', 'nameEncrypted role driverRatingAvg driverRatingCount driverTrustScore')
      .lean();

    const rankedRides = rides
      .map(ride => {
        const driver = ride.driverId ? attachDecryptedName({ ...ride.driverId }) : ride.driverId;
        const normalizedRide = { ...ride, driverId: driver };
        return {
          ...normalizedRide,
          ranking: computeCompositeScore(normalizedRide, from, to),
        };
      })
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

    return res.json({ rides: rankedRides });
  })
);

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
  validate(rideActionParamsSchema, 'params'),
  validate(messageQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const { rideId } = req.params;
    const { bookingId, channel } = req.query;

    const { ride, allowed } = await ensureRideParticipant(rideId, req.user._id);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a leggere i messaggi di questa corsa' });
    }

    const isDriver = ride.driverId.toString() === req.user._id.toString();
    const filter = { ride: ride._id };
    let booking = null;

    if (bookingId) {
      booking = await Booking.findOne({ _id: bookingId, ride: ride._id });
      if (!booking) {
        return res.status(400).json({ message: 'Prenotazione non valida per questa corsa' });
      }
      const isPassengerOwner = booking.passengerId.toString() === req.user._id.toString();
      if (!isDriver && !isPassengerOwner) {
        return res.status(403).json({ message: 'Non autorizzato a leggere questa chat privata' });
      }
    }

    if (channel === 'group') {
      filter.booking = null;
      filter.$or = [{ channel: 'group' }, { channel: { $exists: false } }];
    } else if (channel === 'private') {
      if (!booking) {
        return res.status(400).json({ message: 'Per la chat privata è obbligatorio bookingId' });
      }
      filter.booking = booking._id;
      filter.$or = [{ channel: 'private' }, { channel: { $exists: false } }];
    } else if (booking) {
      filter.channel = 'private';
      filter.booking = booking._id;
    }

    const messages = await Message.find(filter)
      .sort({ timestamp: 1 })
      .populate('sender', 'nameEncrypted email');

    return res.json(messages);
  })
);

router.post(
  '/:rideId/messages',
  authenticate,
  validate(rideActionParamsSchema, 'params'),
  validate(messageSchema),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const { rideId } = req.params;
    const { text, bookingId, channel } = req.body;

    const { ride, allowed } = await ensureRideParticipant(rideId, req.user._id);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a inviare messaggi per questa corsa' });
    }

    const isDriver = ride.driverId.toString() === req.user._id.toString();
    const resolvedChannel = channel || (bookingId ? 'private' : 'group');
    let booking = null;

    if (bookingId) {
      booking = await Booking.findOne({ _id: bookingId, ride: ride._id });

      if (!booking) {
        return res.status(400).json({ message: 'Prenotazione non valida per questa corsa' });
      }

      const isPassengerOwner = booking.passengerId.toString() === req.user._id.toString();
      if (!isDriver && !isPassengerOwner) {
        return res.status(403).json({ message: 'Non autorizzato a scrivere in questa chat privata' });
      }
    }

    if (resolvedChannel === 'group' && !isDriver) {
      return res.status(403).json({ message: 'Solo il driver può scrivere nella chat di gruppo' });
    }

    if (resolvedChannel === 'private' && !booking) {
      return res.status(400).json({ message: 'Per la chat privata è obbligatorio bookingId' });
    }

    if (!isChatWriteWindowOpen(ride, new Date())) {
      return res.status(409).json({ message: 'La chat è chiusa: puoi scrivere fino a 3 ore dopo la fine della corsa' });
    }

    const message = await Message.create({
      ride: ride._id,
      booking: resolvedChannel === 'private' ? booking?._id : null,
      channel: resolvedChannel,
      sender: req.user._id,
      text,
      type: 'chat',
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'nameEncrypted email');

    return res.status(201).json(populated);
  })
);

router.post(
  '/:rideId/start',
  authenticate,
  validate(rideActionParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const ride = await Ride.findById(req.params.rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il driver può avviare la corsa' });
    }

    if (ride.status === 'completed' || ride.status === 'cancelled') {
      return res.status(409).json({ message: 'La corsa non può essere avviata in questo stato' });
    }

    if (ride.status === 'in_progress') {
      return res.json({ message: 'Corsa già in corso', ride });
    }

    ride.status = 'in_progress';
    ride.startedAt = new Date();
    await ride.save();

    await Message.create({
      ride: ride._id,
      booking: null,
      channel: 'group',
      sender: req.user._id,
      type: 'system',
      text: 'La corsa è partita.',
      metadata: {
        event: 'ride_started',
        rideId: ride._id,
      },
      timestamp: new Date(),
    });

    return res.json({ message: 'Corsa avviata', ride });
  })
);

router.post(
  '/:rideId/complete',
  authenticate,
  validate(rideActionParamsSchema, 'params'),
  asyncHandler(async (req, res) => {
    const ride = await Ride.findById(req.params.rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il driver può terminare la corsa' });
    }

    if (ride.status === 'cancelled') {
      return res.status(409).json({ message: 'La corsa è annullata' });
    }

    if (ride.status !== 'completed') {
      ride.status = 'completed';
      ride.completedAt = new Date();
      if (!ride.startedAt) {
        ride.startedAt = ride.time || new Date();
      }
      await ride.save();
    }

    const rewardSettlement = await settleRideCompletionRewards(ride);

    await Message.create({
      ride: ride._id,
      booking: null,
      channel: 'group',
      sender: req.user._id,
      type: 'system',
      text: 'La corsa è terminata.',
      metadata: {
        event: 'ride_completed',
        rideId: ride._id,
        awardedPoints: rewardSettlement.points,
        co2SavedKg: rewardSettlement.co2SavedKg,
      },
      timestamp: new Date(),
    });

    return res.json({
      message: 'Corsa terminata',
      ride,
      rewards: {
        awardedPoints: rewardSettlement.points,
        co2SavedKg: rewardSettlement.co2SavedKg,
      },
    });
  })
);

router.post(
  '/request-notification',
  authenticate,
  validate(requestNotificationSchema),
  asyncHandler(async (req, res) => {
    const {
      from,
      to,
      date,
      fromPlaceId,
      toPlaceId,
      seats,
      luggage,
    } = req.body;

    const { start } = getDayBounds(date);
    const cleanFromPlaceId = sanitizePlaceId(fromPlaceId) || '';
    const cleanToPlaceId = sanitizePlaceId(toPlaceId) || '';
    const fromCity = extractCityToken(from);
    const toCity = extractCityToken(to);

    const existingQuery = {
      userId: req.user._id,
      date: start,
      status: { $in: ['active', 'matched'] },
    };

    if (fromCity && toCity) {
      existingQuery['from.city'] = fromCity;
      existingQuery['to.city'] = toCity;
    } else if (cleanFromPlaceId && cleanToPlaceId) {
      existingQuery['from.placeId'] = cleanFromPlaceId;
      existingQuery['to.placeId'] = cleanToPlaceId;
    } else {
      existingQuery['from.name'] = from;
      existingQuery['to.name'] = to;
    }

    const existingRequest = await RequestedTrip.findOne(existingQuery).sort({ createdAt: -1 });

    let requestedTrip;
    if (existingRequest) {
      existingRequest.from.name = from;
      existingRequest.from.city = fromCity;
      existingRequest.to.name = to;
      existingRequest.to.city = toCity;
      existingRequest.seats = seats;
      existingRequest.luggage = luggage;
      existingRequest.status = 'active';
      existingRequest.notifiedRideIds = [];
      existingRequest.lastNotifiedAt = null;
      requestedTrip = await existingRequest.save();
    } else {
      requestedTrip = await RequestedTrip.create({
        userId: req.user._id,
        from: {
          name: from,
          placeId: cleanFromPlaceId,
          city: fromCity,
        },
        to: {
          name: to,
          placeId: cleanToPlaceId,
          city: toCity,
        },
        date: start,
        seats,
        luggage,
        status: 'active',
      });
    }

    return res.status(201).json({
      message: 'Richiesta salvata. Ti avviseremo via email quando sara disponibile un viaggio compatibile.',
      requestedTrip,
    });
  })
);

export {
  DEFAULT_LUGGAGE_SURCHARGE_EUR,
  computeBookingPricing,
  roundCurrency,
};

export default router;
