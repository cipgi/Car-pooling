import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Message from '../models/Message.js';
import RequestedTrip from '../models/RequestedTrip.js';
import Ride from '../models/Ride.js';
import User from '../models/User.js';
import { authenticate, requireIdentityVerified } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import {
  sendBookingCreatedEmails,
  sendRequestedTripMatchEmail,
  sendRideCancelledEmailToPassenger,
  sendRideUpdatedEmailToPassenger,
} from '../services/notifications.js';
import { GOOGLE_PLACES_API_KEY } from '../config.js';
import { REVIEW_SCORING_POLICY } from '../services/reviewAggregates.js';
import { decryptMessageText } from '../utils/messageCrypto.js';

const router = express.Router();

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
const DEFAULT_SERVICE_FEE_MIN_PER_PASSENGER_EUR = 0.5;
const DEFAULT_SERVICE_FEE_MAX_PER_PASSENGER_EUR = 3;
const DEFAULT_MOTORWAY_DISTANCE_SHARE = 0.72;
const FALLBACK_FROM_COORDS = { lat: 46.06748, lng: 11.12118 };
const FALLBACK_TO_COORDS = { lat: 46.06642, lng: 11.14966 };
const RIDE_CHANGE_LOCK_HOURS = 2;
const REWARD_POINTS_PER_100KM = 250;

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
});

const messageQuerySchema = Joi.object({
  bookingId: Joi.string().hex().length(24),
});

const announcementSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
});

const AUTOMATED_MESSAGE_TYPES = new Set([
  'system',
  'special_request_driver_decision',
  'special_request_passenger_decision',
  'additional_request_submitted',
  'additional_request_surcharge_proposed',
  'additional_request_passenger_decision',
  'additional_request_payment',
]);

function isAutomatedMessageType(type) {
  return AUTOMATED_MESSAGE_TYPES.has(String(type || '').toLowerCase());
}

function sanitizeSenderLabel(value) {
  const label = String(value || '').trim();
  if (!label || label.includes('@') || label.toLowerCase() === 'utente') {
    return '';
  }
  return label;
}

function buildSenderPayload(sender, type) {
  if (!sender) {
    return sender;
  }
  if (typeof sender !== 'object') {
    return sender;
  }
  const senderId = sender._id?.toString?.() || sender._id || sender.id || null;
  if (!senderId) {
    return sender;
  }
  const senderName = isAutomatedMessageType(type)
    ? 'bot'
    : sanitizeSenderLabel(sender.name || sender.email) || 'Partecipante';
  return { _id: senderId, id: senderId, name: senderName };
}

function serializeMessage(message) {
  const raw = message?.toObject ? message.toObject() : { ...message };
  raw.text = decryptMessageText(raw?.textEncrypted, raw?.text);
  delete raw.textEncrypted;
  const senderPayload = buildSenderPayload(message?.sender || raw?.sender, raw?.type);
  if (senderPayload) {
    raw.sender = senderPayload;
  }
  return raw;
}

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
  const variableServiceFeeAmount = roundCurrency(baseTripCost * serviceFeeRate);
  const passengerCount = Math.max(1, Number(seats || 0));
  const splitPeopleCount = passengerCount + 1;
  const basePerPerson = roundCurrency(baseTripCost / splitPeopleCount);

  const rawServiceFeePerPassenger = variableServiceFeeAmount / passengerCount;
  const serviceFeePerPassenger = roundCurrency(Math.max(
    DEFAULT_SERVICE_FEE_MIN_PER_PASSENGER_EUR,
    Math.min(DEFAULT_SERVICE_FEE_MAX_PER_PASSENGER_EUR, rawServiceFeePerPassenger),
  ));
  const minimumServiceFeeAmount = roundCurrency(DEFAULT_SERVICE_FEE_MIN_PER_PASSENGER_EUR * passengerCount);
  const maximumServiceFeeAmount = roundCurrency(DEFAULT_SERVICE_FEE_MAX_PER_PASSENGER_EUR * passengerCount);
  const serviceFeeAmount = roundCurrency(serviceFeePerPassenger * passengerCount);
  const grossTripCost = roundCurrency(baseTripCost + serviceFeeAmount);
  const pricePerPerson = roundCurrency(basePerPerson + serviceFeePerPassenger);

  return {
    distanceKm: Number(distanceKm.toFixed(2)),
    motorwayDistanceKm: Number(motorwayDistanceKm.toFixed(2)),
    fuelCost: roundCurrency(resolvedFuelCost),
    tollCost: roundCurrency(resolvedTollCost),
    baseTripCost,
    serviceFeeRate,
    basePerPerson,
    passengerCount,
    serviceFeePerPassenger,
    serviceFeeAmount,
    minimumServiceFeeAmount,
    maximumServiceFeeAmount,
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
  }).populate('userId', 'name email');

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
    status: { $ne: 'cancelled' },
  });

  return { ride, allowed: Boolean(booking) };
}

async function syncCompletedRides() {
  return;
}

function isSameCalendarDay(leftDate, rightDate) {
  if (!leftDate || !rightDate) {
    return false;
  }
  return leftDate.getFullYear() === rightDate.getFullYear()
    && leftDate.getMonth() === rightDate.getMonth()
    && leftDate.getDate() === rightDate.getDate();
}

function calculateRideRewardPoints(distanceMeters) {
  const distanceKm = Number(distanceMeters || 0) / 1000;
  if (!Number.isFinite(distanceKm) || distanceKm <= 0) {
    return 0;
  }

  const hundredKmBlocks = Math.floor(distanceKm / 100);
  return Math.max(0, hundredKmBlocks * REWARD_POINTS_PER_100KM);
}

async function grantRideRewardsIfNeeded(ride) {
  if (!ride || ride.rewardsGranted) {
    return { pointsPerParticipant: Number(ride?.rewardPointsGranted || 0), participantCount: 0 };
  }

  const pointsPerParticipant = calculateRideRewardPoints(ride.distanceValue);
  const participantIds = new Set();
  participantIds.add(String(ride.driverId));
  (ride.passengers || []).forEach((passengerEntry) => {
    if (passengerEntry?.passenger) {
      participantIds.add(String(passengerEntry.passenger));
    }
  });
  const participantObjectIds = [...participantIds];

  if (pointsPerParticipant > 0 && participantObjectIds.length > 0) {
    await User.updateMany(
      { _id: { $in: participantObjectIds } },
      {
        $inc: {
          rewardBalance: pointsPerParticipant,
          rewardLifetimePoints: pointsPerParticipant,
        },
      }
    );
  }

  ride.rewardsGranted = true;
  ride.rewardPointsGranted = pointsPerParticipant;
  return { pointsPerParticipant, participantCount: participantObjectIds.length };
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
    tollCostValue: undefined,
  };

  if (!GOOGLE_PLACES_API_KEY) {
    return metrics;
  }

  try {
    const waypointFrom = fromPlaceId
      ? { placeId: fromPlaceId }
      : { location: { latLng: { latitude: fromLat, longitude: fromLng } } };
    const waypointTo = toPlaceId
      ? { placeId: toPlaceId }
      : { location: { latLng: { latitude: toLat, longitude: toLng } } };

    const url = 'https://routes.googleapis.com/directions/v2:computeRoutes';
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-goog-api-key': GOOGLE_PLACES_API_KEY,
        'x-goog-fieldmask': 'routes.distanceMeters,routes.duration,routes.travelAdvisory.tollInfo,routes.legs.travelAdvisory.tollInfo',
      },
      body: JSON.stringify({
        origin: waypointFrom,
        destination: waypointTo,
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
        computeAlternativeRoutes: false,
        units: 'METRIC',
        languageCode: 'it-IT',
        extraComputations: ['TOLLS'],
      }),
    });

    if (!response.ok) {
      console.error('Google Routes API error', { status: response.status });
      return metrics;
    }

    const data = await response.json();
    const primaryRoute = Array.isArray(data?.routes) ? data.routes[0] : null;
    if (!primaryRoute) {
      return metrics;
    }

    const distanceValue = Number(primaryRoute?.distanceMeters || 0);
    const durationSeconds = String(primaryRoute?.duration || '').endsWith('s')
      ? Number.parseFloat(String(primaryRoute.duration).slice(0, -1))
      : Number(primaryRoute?.duration || 0);

    const estimatedPrices = primaryRoute?.travelAdvisory?.tollInfo?.estimatedPrice;
    const legEstimatedPrices = Array.isArray(primaryRoute?.legs)
      ? primaryRoute.legs.flatMap(leg => (leg?.travelAdvisory?.tollInfo?.estimatedPrice || []))
      : [];
    const tollCandidates = Array.isArray(estimatedPrices) && estimatedPrices.length > 0 ? estimatedPrices : legEstimatedPrices;
    const eurCandidate = tollCandidates.find(item => String(item?.currencyCode || '').toUpperCase() === 'EUR');
    const tollMoney = eurCandidate || tollCandidates[0];
    const tollCostValue = tollMoney
      ? roundCurrency(Number(tollMoney?.units || 0) + (Number(tollMoney?.nanos || 0) / 1e9))
      : undefined;

    metrics = {
      distanceValue: Number.isFinite(distanceValue) && distanceValue > 0 ? distanceValue : metrics.distanceValue,
      durationValue: Number.isFinite(durationSeconds) && durationSeconds > 0 ? Math.round(durationSeconds) : metrics.durationValue,
      motorwayDistanceValue: Math.round((Number.isFinite(distanceValue) && distanceValue > 0 ? distanceValue : metrics.distanceValue) * DEFAULT_MOTORWAY_DISTANCE_SHARE),
      tollCostValue,
    };
  } catch (err) {
    console.error('Errore fetch Google Routes:', err);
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

    const resolvedTollCost = typeof tollCost === 'number' ? tollCost : metrics.tollCostValue;
    const tripPricing = computeRidePricing({
      distanceMeters: metrics.distanceValue,
      motorwayDistanceMeters: metrics.motorwayDistanceValue,
      seats,
      fuelCost,
      tollCost: resolvedTollCost,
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
        passengerCount: tripPricing.passengerCount,
        basePerPerson: tripPricing.basePerPerson,
        serviceFeePerPassenger: tripPricing.serviceFeePerPassenger,
        serviceFeeAmount: tripPricing.serviceFeeAmount,
        grossTripCost: tripPricing.grossTripCost,
        splitPeopleCount: tripPricing.splitPeopleCount,
        pricePerPerson: tripPricing.pricePerPerson,
        minimumServiceFeeAmount: tripPricing.minimumServiceFeeAmount,
        maximumServiceFeeAmount: tripPricing.maximumServiceFeeAmount,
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
  '/mine',
  authenticate,
  requireIdentityVerified,
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const rides = await Ride.find({
      driverId: req.user._id,
      status: { $ne: 'cancelled' },
    })
      .sort({ time: 1 })
      .populate('driverId', 'name role driverRatingAvg driverRatingCount driverTrustScore')
      .lean();

    return res.json({ rides });
  })
);

router.get(
  '/public/:rideId',
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const ride = await Ride.findById(req.params.rideId)
      .populate('driverId', 'name role driverRatingAvg driverRatingCount driverTrustScore')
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
      .populate('driverId', 'name role driverRatingAvg driverRatingCount driverTrustScore')
      .lean();

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    return res.json({ ride });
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
      tollCost: typeof req.body.tollCost === 'number' ? req.body.tollCost : metrics.tollCostValue,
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
      passengerCount: tripPricing.passengerCount,
      basePerPerson: tripPricing.basePerPerson,
      serviceFeePerPassenger: tripPricing.serviceFeePerPassenger,
      serviceFeeAmount: tripPricing.serviceFeeAmount,
      grossTripCost: tripPricing.grossTripCost,
      splitPeopleCount: tripPricing.splitPeopleCount,
      pricePerPerson: tripPricing.pricePerPerson,
      minimumServiceFeeAmount: tripPricing.minimumServiceFeeAmount,
      maximumServiceFeeAmount: tripPricing.maximumServiceFeeAmount,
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
  '/:rideId/start',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const ride = await Ride.findById(rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo l autista puo avviare la corsa' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(409).json({ message: 'La corsa non e in stato pianificato' });
    }

    const now = new Date();
    if (!isSameCalendarDay(new Date(ride.time), now)) {
      return res.status(409).json({ message: 'La corsa puo essere avviata solo il giorno della partenza' });
    }

    ride.status = 'in_progress';
    ride.startedAt = now;
    await ride.save();

    const announcement = await Message.create({
      ride: ride._id,
      sender: req.user._id,
      text: 'La corsa è iniziata. Buon viaggio a tutti!',
      type: 'announcement',
      metadata: { event: 'ride_started' },
      timestamp: now,
    });

    const populatedAnnouncement = await announcement.populate('sender', 'nameEncrypted email');
    return res.json({
      message: 'Corsa avviata con successo',
      ride,
      announcement: serializeMessage(populatedAnnouncement),
    });
  })
);

router.post(
  '/:rideId/complete',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const ride = await Ride.findById(rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo l autista puo chiudere la corsa' });
    }

    if (ride.status !== 'in_progress') {
      return res.status(409).json({ message: 'La corsa non e in stato iniziata' });
    }

    const now = new Date();
    ride.status = 'completed';
    ride.completedAt = now;
    if (!ride.startedAt) {
      ride.startedAt = now;
    }
    const rewardsPayload = await grantRideRewardsIfNeeded(ride);
    await ride.save();

    const rewardSnippet = rewardsPayload.pointsPerParticipant > 0
      ? ` Sono stati assegnati ${rewardsPayload.pointsPerParticipant} punti reward per partecipante.`
      : '';
    const announcement = await Message.create({
      ride: ride._id,
      sender: req.user._id,
      text: `La corsa è terminata.${rewardSnippet}`.trim(),
      type: 'announcement',
      metadata: {
        event: 'ride_completed',
        rewardPointsPerParticipant: rewardsPayload.pointsPerParticipant,
      },
      timestamp: now,
    });

    const populatedAnnouncement = await announcement.populate('sender', 'nameEncrypted email');
    return res.json({
      message: 'Corsa conclusa con successo',
      ride,
      rewards: rewardsPayload,
      announcement: serializeMessage(populatedAnnouncement),
    });
  })
);

router.get(
  '/:rideId/announcements',
  authenticate,
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const { ride, allowed } = await ensureRideParticipant(rideId, req.user._id);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a leggere gli avvisi di questa corsa' });
    }

    const messages = await Message.find({
      ride: ride._id,
      $or: [
        { type: 'announcement' },
        { type: 'system', 'metadata.event': 'passenger_joined' },
      ],
    })
      .sort({ timestamp: 1 })
      .populate('sender', 'nameEncrypted email');

    await Message.updateMany(
      {
        _id: { $in: messages.map(item => item._id) },
      },
      {
        $addToSet: { readBy: req.user._id },
      }
    );

    return res.json(messages.map(serializeMessage));
  })
);

router.post(
  '/:rideId/announcements',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  validate(announcementSchema),
  asyncHandler(async (req, res) => {
    const { rideId } = req.params;
    const { text } = req.body;
    const ride = await Ride.findById(rideId);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa non trovata' });
    }

    if (ride.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo l autista puo inviare avvisi' });
    }

    if (ride.status === 'cancelled' || ride.status === 'completed') {
      return res.status(409).json({ message: 'Gli avvisi non sono disponibili su corse chiuse' });
    }

    const message = await Message.create({
      ride: ride._id,
      sender: req.user._id,
      text,
      type: 'announcement',
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'nameEncrypted email');
    return res.status(201).json(serializeMessage(populated));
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
      User.findById(userId).select('name email'),
      User.findById(ride.driverId).select('name email'),
    ]);

    if (!hasSpecialRequest) {
      const passengerName = String(passenger?.name || req.user?.name || '').trim() || 'Passeggero';
      await Message.create({
        ride: ride._id,
        booking: booking._id,
        sender: userId,
        type: 'system',
        text: `${passengerName} si è unito al viaggio!`,
        metadata: {
          event: 'passenger_joined',
          bookingId: booking._id.toString(),
          passengerId: userId.toString(),
          passengerName,
        },
        timestamp: new Date(),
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
        message: 'Richiesta inviata al driver. Attendi risposta in chat (accettata o rifiutata).',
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
    const query = {
      status: 'scheduled',
      time: { $gte: now },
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
  validate(messageQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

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
      .populate('sender', 'nameEncrypted email');

    await Message.updateMany(
      {
        _id: { $in: messages.map(item => item._id) },
      },
      {
        $addToSet: { readBy: req.user._id },
      }
    );

    return res.json(messages.map(serializeMessage));
  })
);

router.post(
  '/:rideId/messages',
  authenticate,
  validate(messageSchema),
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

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
      type: 'chat',
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'nameEncrypted email');

    return res.status(201).json(serializeMessage(populated));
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
