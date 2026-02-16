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
import {
  sendBookingStatusUpdatedEmail,
  sendSpecialRequestRejectedEmail,
} from '../services/notifications.js';
import { decryptMessageText } from '../utils/messageCrypto.js';

const router = express.Router();

const bookingStatusSchema = Joi.object({
  status: Joi.string().valid('confirmed', 'cancelled').required(),
});

const messageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
});

const driverSpecialRequestDecisionSchema = Joi.object({
  decision: Joi.string().valid('accept', 'reject').required(),
  reason: Joi.string().trim().allow('').max(500).default(''),
});

const passengerSpecialRequestResponseSchema = Joi.object({
  accept: Joi.boolean().required(),
});

const passengerSpecialRequestPaymentSchema = Joi.object({
  paymentMethod: Joi.string().trim().valid('card', 'paypal', 'apple_pay', 'google_pay').default('card'),
  amount: Joi.number().greater(0).optional(),
}).default({});

const additionalRequestCreateSchema = Joi.object({
  summary: Joi.string().trim().min(3).max(500).required(),
});

const additionalRequestProposalSchema = Joi.object({
  summary: Joi.string().trim().min(3).max(500).required(),
  surchargeAmount: Joi.number().greater(0).required(),
});

const additionalRequestDecisionSchema = Joi.object({
  accept: Joi.boolean().required(),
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

function roundCurrency(value) {
  const normalized = Number(value || 0);
  return Math.max(0, Number(normalized.toFixed(2)));
}

function getAdditionalRequestTotals(additionalRequests = []) {
  const source = Array.isArray(additionalRequests) ? additionalRequests : [];

  const totals = source.reduce((acc, item) => {
    const amount = roundCurrency(item?.surchargeAmount || 0);
    const status = String(item?.status || '');

    acc.totalAmount = roundCurrency(acc.totalAmount + amount);

    if (status === 'accepted') {
      acc.acceptedUnpaidAmount = roundCurrency(acc.acceptedUnpaidAmount + amount);
      acc.acceptedUnpaidCount += 1;
    }

    if (status === 'paid') {
      acc.paidAmount = roundCurrency(acc.paidAmount + amount);
      acc.paidCount += 1;
    }

    if (status === 'surcharge_proposed') {
      acc.pendingDecisionAmount = roundCurrency(acc.pendingDecisionAmount + amount);
      acc.pendingDecisionCount += 1;
    }

    return acc;
  }, {
    totalAmount: 0,
    acceptedUnpaidAmount: 0,
    acceptedUnpaidCount: 0,
    paidAmount: 0,
    paidCount: 0,
    pendingDecisionAmount: 0,
    pendingDecisionCount: 0,
  });

  return totals;
}

function isBookingConfirmed(booking) {
  return String(booking?.status || '').toLowerCase() === 'confirmed';
}

function hasRidePassengerEntry(ride, bookingId) {
  return ride.passengers.some(passenger => passenger.booking?.toString() === bookingId.toString());
}

function addRidePassengerEntryIfMissing(ride, booking) {
  if (!hasRidePassengerEntry(ride, booking._id)) {
    ride.passengers.push({
      passenger: booking.passengerId,
      seats: booking.seats,
      luggage: booking.luggage || 0,
      booking: booking._id,
    });
  }
}

function removeRidePassengerEntry(ride, bookingId) {
  ride.passengers = ride.passengers.filter(
    passenger => passenger.booking?.toString() !== bookingId.toString()
  );
}

function restoreRideCapacity(ride, booking) {
  ride.seats += booking.seats;
  ride.luggage += Number(booking.luggage || 0);
  removeRidePassengerEntry(ride, booking._id);
}

function reserveRideCapacity(ride, booking) {
  if (ride.seats < booking.seats) {
    return { ok: false, message: 'Posti esauriti' };
  }

  if (ride.luggage < Number(booking.luggage || 0)) {
    return { ok: false, message: 'Spazio valigie insufficiente' };
  }

  ride.seats -= booking.seats;
  ride.luggage -= Number(booking.luggage || 0);
  addRidePassengerEntryIfMissing(ride, booking);

  return { ok: true };
}

async function syncCompletedRides() {
  return;
}

async function markRideCompletedIfPast(ride) {
  return ride;
}

async function ensureBookingParticipant(bookingId, userId) {
  const booking = await Booking.findById(bookingId);

  if (!booking) {
    return { booking: null, allowed: false };
  }

  const isOwner =
    booking.passengerId.toString() === userId.toString() ||
    booking.driverId.toString() === userId.toString();

  return { booking, allowed: isOwner };
}

router.get(
  '/mine',
  authenticate,
  requireIdentityVerified,
  asyncHandler(async (req, res) => {
    await syncCompletedRides();

    const scope = String(req.query.scope || '').toLowerCase();
    const filter = scope === 'chat'
      ? {
          $or: [
            { passengerId: req.user._id, status: { $ne: 'cancelled' } },
            { driverId: req.user._id },
          ],
        }
      : { passengerId: req.user._id, status: { $ne: 'cancelled' } };

    const bookings = await Booking.find(filter)
      .sort({ time: 1 })
      .populate('driverId')
      .populate('passengerId', 'nameEncrypted email')
      .populate('ride');

    const formattedBookings = bookings.map((booking) => {
      const bookingObject = booking.toObject();
      const viewerRole = booking.passengerId.toString() === req.user._id.toString()
        ? 'passenger'
        : 'driver';
      const additionalRequestTotals = getAdditionalRequestTotals(bookingObject.additionalRequests);

      return {
        ...bookingObject,
        driver: booking.driverId ? booking.driverId.name : 'Autista',
        driverId: booking.driverId ? booking.driverId._id : booking.driverId,
        passengerName: booking.passengerId ? booking.passengerId.name : 'Passeggero',
        driverName: booking.driverId ? booking.driverId.name : 'Autista',
        passengerId: booking.passengerId ? booking.passengerId._id : booking.passengerId,
        viewerRole,
        additionalRequestTotals,
      };
    });

    return res.json(formattedBookings);
  })
);

router.get(
  '/chat-notifications',
  authenticate,
  asyncHandler(async (req, res) => {
    const userId = req.user._id;

    const bookings = await Booking.find({
      $or: [
        { passengerId: userId, status: { $ne: 'cancelled' } },
        { driverId: userId },
      ],
    })
      .select('_id ride from to time driverId passengerId')
      .populate('driverId', 'name')
      .populate('passengerId', 'name')
      .lean();

    const bookingIds = bookings.map(item => item._id);
    const rideIds = [...new Set(bookings.map(item => String(item.ride)))];
    const rides = await Ride.find({ _id: { $in: rideIds } })
      .select('_id from to time')
      .lean();
    const rideById = rides.reduce((acc, item) => {
      acc[String(item._id)] = item;
      return acc;
    }, {});
    const bookingById = bookings.reduce((acc, item) => {
      acc[String(item._id)] = item;
      return acc;
    }, {});

    const notifications = await Message.find({
      sender: { $ne: userId },
      ride: { $in: rideIds },
      $or: [
        { booking: null },
        { booking: { $in: bookingIds } },
      ],
      readBy: { $ne: userId },
      type: {
        $in: [
          'chat',
          'announcement',
          'system',
          'special_request_notification',
          'special_request_driver_decision',
          'special_request_passenger_decision',
          'additional_request_submitted',
          'additional_request_surcharge_proposed',
          'additional_request_passenger_decision',
          'additional_request_payment',
        ],
      },
    })
      .sort({ timestamp: -1 })
      .limit(100)
      .populate('sender', 'nameEncrypted email');

    const payload = notifications.map((item) => {
      const booking = item.booking ? bookingById[String(item.booking)] : null;
      const ride = rideById[String(item.ride)] || null;
      const routeFrom = booking?.from?.name || ride?.from?.name || 'Partenza';
      const routeTo = booking?.to?.name || ride?.to?.name || 'Destinazione';
      return {
        id: item._id?.toString?.() || item._id,
        messageId: item._id?.toString?.() || item._id,
        type: item.type,
        text: decryptMessageText(item.textEncrypted, item.text),
        timestamp: item.timestamp || item.createdAt,
        rideId: item.ride?.toString?.() || item.ride,
        bookingId: item.booking?.toString?.() || item.booking || null,
        routeLabel: `${routeFrom} → ${routeTo}`,
        sender: {
          id: item.sender?._id?.toString?.() || item.sender?._id || null,
          name: isAutomatedMessageType(item.type)
            ? 'bot'
            : sanitizeSenderLabel(item.sender?.name) || 'Partecipante',
        },
      };
    });

    return res.json({ notifications: payload });
  })
);

router.get(
  '/:bookingId/messages',
  authenticate,
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;

    const { booking, allowed } = await ensureBookingParticipant(bookingId, req.user._id);

    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a consultare i messaggi di questa prenotazione' });
    }

    const messages = await Message.find({ booking: booking._id })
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
  '/:bookingId/messages',
  authenticate,
  validate(messageSchema),
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;
    const { text } = req.body;

    const { booking, allowed } = await ensureBookingParticipant(bookingId, req.user._id);

    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (!allowed) {
      return res.status(403).json({ message: 'Non autorizzato a inviare messaggi per questa prenotazione' });
    }

    const message = await Message.create({
      ride: booking.ride,
      booking: booking._id,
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
  '/:bookingId/additional-requests',
  authenticate,
  requireIdentityVerified,
  validate(additionalRequestCreateSchema),
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;
    const { summary } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il passeggero puo inviare richieste aggiuntive' });
    }

    if (booking.status === 'cancelled') {
      return res.status(409).json({ message: 'Prenotazione annullata: richieste aggiuntive non disponibili' });
    }

    if (!Array.isArray(booking.additionalRequests)) {
      booking.additionalRequests = [];
    }

    const now = new Date();
    booking.additionalRequests.push({
      passengerSummary: summary,
      driverSummary: '',
      surchargeAmount: 0,
      status: 'submitted',
      createdAt: now,
    });
    await booking.save();

    const createdRequest = booking.additionalRequests[booking.additionalRequests.length - 1];
    const requestId = createdRequest?._id;

    await Message.create({
      ride: booking.ride,
      booking: booking._id,
      sender: req.user._id,
      text: `Nuova richiesta extra: ${summary}`,
      type: 'additional_request_submitted',
      metadata: {
        bookingId: booking._id,
        additionalRequestId: requestId,
        passengerSummary: summary,
        status: 'submitted',
      },
      timestamp: now,
    });

    return res.status(201).json({
      message: 'Richiesta extra inviata al driver.',
      additionalRequest: createdRequest,
      additionalRequestTotals: getAdditionalRequestTotals(booking.additionalRequests),
    });
  })
);

router.post(
  '/:bookingId/additional-requests/:requestId/proposal',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  validate(additionalRequestProposalSchema),
  asyncHandler(async (req, res) => {
    const { bookingId, requestId } = req.params;
    const { summary, surchargeAmount } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il driver puo proporre un supplemento' });
    }

    if (!Array.isArray(booking.additionalRequests)) {
      booking.additionalRequests = [];
    }

    const additionalRequest = booking.additionalRequests.id(requestId);
    if (!additionalRequest) {
      return res.status(404).json({ message: 'Richiesta extra non trovata' });
    }

    if (additionalRequest.status !== 'submitted') {
      return res.status(409).json({ message: 'La richiesta extra non e in stato proponibile' });
    }

    const roundedSurcharge = roundCurrency(surchargeAmount);
    if (!Number.isFinite(roundedSurcharge) || roundedSurcharge <= 0) {
      return res.status(400).json({ message: 'Inserisci un importo valido maggiore di zero' });
    }

    const now = new Date();
    additionalRequest.driverSummary = summary;
    additionalRequest.surchargeAmount = roundedSurcharge;
    additionalRequest.status = 'surcharge_proposed';
    additionalRequest.proposedAt = now;
    await booking.save();

    await Message.create({
      ride: booking.ride,
      booking: booking._id,
      sender: req.user._id,
      text: `Proposta extra: ${summary} (supplemento €${roundedSurcharge.toFixed(2)})`,
      type: 'additional_request_surcharge_proposed',
      metadata: {
        bookingId: booking._id,
        additionalRequestId: additionalRequest._id,
        passengerSummary: additionalRequest.passengerSummary,
        driverSummary: summary,
        surchargeAmount: roundedSurcharge,
        status: 'surcharge_proposed',
      },
      timestamp: now,
    });

    return res.json({
      message: 'Proposta inviata al passeggero.',
      additionalRequest,
      additionalRequestTotals: getAdditionalRequestTotals(booking.additionalRequests),
    });
  })
);

router.post(
  '/:bookingId/additional-requests/:requestId/passenger-response',
  authenticate,
  requireIdentityVerified,
  validate(additionalRequestDecisionSchema),
  asyncHandler(async (req, res) => {
    const { bookingId, requestId } = req.params;
    const { accept } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il passeggero puo rispondere al supplemento' });
    }

    if (!Array.isArray(booking.additionalRequests)) {
      booking.additionalRequests = [];
    }

    const additionalRequest = booking.additionalRequests.id(requestId);
    if (!additionalRequest) {
      return res.status(404).json({ message: 'Richiesta extra non trovata' });
    }

    if (additionalRequest.status !== 'surcharge_proposed') {
      return res.status(409).json({ message: 'Nessun supplemento in attesa per questa richiesta extra' });
    }

    const now = new Date();
    additionalRequest.status = accept ? 'accepted' : 'rejected';
    additionalRequest.passengerDecisionAt = now;
    await booking.save();

    await Message.create({
      ride: booking.ride,
      booking: booking._id,
      sender: req.user._id,
      text: accept
        ? 'Supplemento accettato dal passeggero.'
        : 'Supplemento rifiutato dal passeggero.',
      type: 'additional_request_passenger_decision',
      metadata: {
        bookingId: booking._id,
        additionalRequestId: additionalRequest._id,
        decision: accept ? 'accepted' : 'rejected',
        surchargeAmount: roundCurrency(additionalRequest.surchargeAmount || 0),
        status: additionalRequest.status,
      },
      timestamp: now,
    });

    return res.json({
      message: accept ? 'Supplemento accettato.' : 'Supplemento rifiutato.',
      additionalRequest,
      additionalRequestTotals: getAdditionalRequestTotals(booking.additionalRequests),
    });
  })
);

router.post(
  '/:bookingId/additional-requests/pay',
  authenticate,
  requireIdentityVerified,
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il passeggero puo procedere al pagamento dei supplementi' });
    }

    if (!Array.isArray(booking.additionalRequests)) {
      booking.additionalRequests = [];
    }

    const acceptedRequests = booking.additionalRequests.filter(item => item.status === 'accepted');
    if (!acceptedRequests.length) {
      return res.status(409).json({ message: 'Nessun supplemento accettato da pagare' });
    }

    const totalPaidAmount = roundCurrency(
      acceptedRequests.reduce((sum, item) => sum + Number(item.surchargeAmount || 0), 0)
    );
    const now = new Date();

    acceptedRequests.forEach((item) => {
      item.status = 'paid';
      item.paidAt = now;
    });
    await booking.save();

    await Message.create({
      ride: booking.ride,
      booking: booking._id,
      sender: req.user._id,
      text: `Pagamento supplementi completato: €${totalPaidAmount.toFixed(2)}.`,
      type: 'additional_request_payment',
      metadata: {
        bookingId: booking._id,
        paidRequestCount: acceptedRequests.length,
        totalPaidAmount,
      },
      timestamp: now,
    });

    return res.json({
      message: 'Pagamento supplementi completato (simulato).',
      paidRequestCount: acceptedRequests.length,
      totalPaidAmount,
      additionalRequestTotals: getAdditionalRequestTotals(booking.additionalRequests),
    });
  })
);

router.post(
  '/:bookingId/special-request/driver-decision',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  validate(driverSpecialRequestDecisionSchema),
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;
    const { decision, reason } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Non autorizzato a gestire questa richiesta speciale' });
    }

    const currentSpecialStatus = booking.specialRequest?.status;
    if (booking.status !== 'pending_special_request' || currentSpecialStatus !== 'pending_driver_review') {
      return res.status(409).json({ message: 'Nessuna richiesta speciale in attesa di revisione driver' });
    }

    const ride = await Ride.findById(booking.ride);
    await markRideCompletedIfPast(ride);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non consente aggiornamenti' });
    }

    if (decision === 'reject' && !reason) {
      return res.status(400).json({ message: 'Specifica una motivazione per il rifiuto' });
    }

    const now = new Date();

    if (decision === 'accept') {
      if (ride.seats < booking.seats) {
        return res.status(409).json({ message: 'Posti esauriti' });
      }

      if (ride.luggage < Number(booking.luggage || 0)) {
        return res.status(409).json({ message: 'Spazio valigie insufficiente' });
      }

      booking.status = 'pending';
      booking.specialRequest.status = 'accepted';
      booking.specialRequest.driverResponseReason = reason || '';
      booking.specialRequest.surchargeAmount = 0;
      booking.specialRequest.driverDecisionAt = now;

      booking.pricing.specialRequestSurchargeAmount = 0;
      booking.pricing.totalAmount = roundCurrency(
        Number(booking.pricing.baseAmount || 0) + Number(booking.pricing.luggageSurchargeAmount || 0)
      );
      booking.price = booking.pricing.totalAmount;

      await booking.save();

      await Message.create({
        ride: ride._id,
        booking: booking._id,
        sender: req.user._id,
        type: 'special_request_driver_decision',
        text: 'Richiesta speciale accettata dal driver. Completa il pagamento per confermare.',
        metadata: {
          bookingId: booking._id,
          decision: 'accepted',
          reason: reason || '',
          surchargeAmount: 0,
          requiresPayment: true,
        },
        timestamp: now,
      });

      return res.json({
        message: 'Richiesta speciale accettata. In attesa di pagamento passeggero.',
        booking,
      });
    }

    if (decision === 'reject') {
      booking.status = 'cancelled';
      booking.specialRequest.status = 'rejected';
      booking.specialRequest.driverResponseReason = reason;
      booking.specialRequest.driverDecisionAt = now;

      await booking.save();

      await Message.create({
        ride: ride._id,
        booking: booking._id,
        sender: req.user._id,
        type: 'special_request_driver_decision',
        text: `Richiesta speciale rifiutata dal driver: ${reason}. Prenotazione terminata.`,
        metadata: {
          bookingId: booking._id,
          decision: 'rejected',
          reason,
          surchargeAmount: 0,
        },
        timestamp: now,
      });

      const passenger = await User.findById(booking.passengerId).select('email name');
      void sendSpecialRequestRejectedEmail({
        booking,
        ride: {
          from: ride?.from?.name || '-',
          to: ride?.to?.name || '-',
          time: ride?.time,
        },
        passenger,
        reason,
      }).catch((error) => {
        console.error('Invio email rifiuto richiesta speciale fallito', {
          bookingId: booking._id.toString(),
          error: error.message,
        });
      });

      return res.json({ message: 'Richiesta speciale rifiutata', booking });
    }
    return res.status(400).json({ message: 'Decisione non valida' });
  })
);

router.post(
  '/:bookingId/special-request/pay',
  authenticate,
  requireIdentityVerified,
  validate(passengerSpecialRequestPaymentSchema),
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Solo il passeggero puo procedere al pagamento' });
    }

    const currentSpecialStatus = booking.specialRequest?.status;
    const currentBookingStatus = String(booking.status || '').toLowerCase();
    if (
      (currentBookingStatus !== 'pending' && currentBookingStatus !== 'pending_special_request')
      || currentSpecialStatus !== 'accepted'
    ) {
      return res.status(409).json({ message: 'Nessun pagamento in attesa per questa richiesta speciale' });
    }

    const ride = await Ride.findById(booking.ride);
    await markRideCompletedIfPast(ride);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non consente aggiornamenti' });
    }

    const reserveResult = reserveRideCapacity(ride, booking);
    if (!reserveResult.ok) {
      return res.status(409).json({ message: reserveResult.message });
    }

    const now = new Date();
    booking.status = 'confirmed';
    booking.specialRequest.passengerDecisionAt = now;

    await Promise.all([ride.save(), booking.save()]);

    const passengerName = String(req.user?.name || '').trim() || 'Passeggero';

    await Message.create({
      ride: ride._id,
      booking: booking._id,
      sender: booking.passengerId,
      type: 'special_request_passenger_decision',
      text: 'Pagamento completato dal passeggero. Prenotazione confermata.',
      metadata: {
        bookingId: booking._id,
        decision: 'payment_confirmed',
      },
      timestamp: now,
    });

    await Message.create({
      ride: ride._id,
      booking: booking._id,
      sender: booking.passengerId,
      type: 'system',
      text: `${passengerName} si è unito al viaggio!`,
      metadata: {
        event: 'passenger_joined',
        bookingId: booking._id.toString(),
        passengerId: booking.passengerId.toString(),
        passengerName,
      },
      timestamp: now,
    });

    return res.json({ message: 'Pagamento completato. Prenotazione confermata.', booking });
  })
);

router.post(
  '/:bookingId/special-request/passenger-response',
  authenticate,
  requireIdentityVerified,
  validate(passengerSpecialRequestResponseSchema),
  asyncHandler(async (req, res) => {
    const { bookingId } = req.params;
    const { accept } = req.body;

    const booking = await Booking.findById(bookingId);
    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Non autorizzato a rispondere a questa richiesta speciale' });
    }

    if (booking.status !== 'pending_special_request' || booking.specialRequest?.status !== 'surcharge_proposed') {
      return res.status(409).json({ message: 'Nessun sovrapprezzo in attesa di risposta' });
    }

    const ride = await Ride.findById(booking.ride);
    await markRideCompletedIfPast(ride);
    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non consente aggiornamenti' });
    }

    const now = new Date();

      if (accept) {
        const reserveResult = reserveRideCapacity(ride, booking);
        if (!reserveResult.ok) {
          return res.status(409).json({ message: reserveResult.message });
        }

      booking.status = 'confirmed';
      booking.specialRequest.status = 'surcharge_accepted';
      booking.specialRequest.passengerDecisionAt = now;

      await Promise.all([ride.save(), booking.save()]);

        await Message.create({
          ride: ride._id,
          booking: booking._id,
          sender: req.user._id,
          type: 'special_request_passenger_decision',
          text: 'Pagamento completato dal passeggero. Prenotazione confermata.',
          metadata: {
            bookingId: booking._id,
            decision: 'payment_confirmed',
            surchargeAmount: booking.specialRequest?.surchargeAmount || 0,
          },
          timestamp: now,
        });

        const passengerName = String(req.user?.name || '').trim() || 'Passeggero';

        await Message.create({
          ride: ride._id,
          booking: booking._id,
          sender: booking.passengerId,
          type: 'system',
          text: `${passengerName} si è unito al viaggio!`,
          metadata: {
            event: 'passenger_joined',
            bookingId: booking._id.toString(),
            passengerId: booking.passengerId.toString(),
            passengerName,
          },
          timestamp: now,
        });

        return res.json({ message: 'Pagamento completato. Prenotazione confermata.', booking });
      }

    booking.status = 'cancelled';
    booking.specialRequest.status = 'surcharge_rejected';
    booking.specialRequest.passengerDecisionAt = now;

    await booking.save();

    await Message.create({
      ride: ride._id,
      booking: booking._id,
      sender: req.user._id,
      type: 'special_request_passenger_decision',
      text: 'Sovrapprezzo rifiutato dal passeggero. Prenotazione annullata.',
      metadata: {
        bookingId: booking._id,
        decision: 'surcharge_rejected',
        surchargeAmount: booking.specialRequest?.surchargeAmount || 0,
      },
      timestamp: now,
    });

    return res.json({ message: 'Sovrapprezzo rifiutato. Prenotazione annullata.', booking });
  })
);

router.patch(
  '/:bookingId/status',
  authenticate,
  requireIdentityVerified,
  requireRole('driver'),
  validate(bookingStatusSchema),
  asyncHandler(async (req, res) => {
    const booking = await Booking.findById(req.params.bookingId);

    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.driverId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Non autorizzato a modificare questa prenotazione' });
    }

    const ride = await Ride.findById(booking.ride);
    await markRideCompletedIfPast(ride);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non consente aggiornamenti' });
    }

    const nextStatus = req.body.status;
    const isCurrentlyConfirmed = isBookingConfirmed(booking);
    const specialRequestStatus = booking.specialRequest?.status || 'none';

    if (
      nextStatus === 'confirmed' &&
      (specialRequestStatus === 'pending_driver_review' || specialRequestStatus === 'surcharge_proposed')
    ) {
      return res.status(409).json({
        message: 'Usa il flusso richieste speciali per confermare questa prenotazione',
      });
    }

    if (nextStatus === 'confirmed') {
      if (isCurrentlyConfirmed) {
        return res.json(booking);
      }

      const reserveResult = reserveRideCapacity(ride, booking);
      if (!reserveResult.ok) {
        return res.status(409).json({ message: reserveResult.message });
      }
    }

    if (nextStatus === 'cancelled') {
      if (isCurrentlyConfirmed) {
        restoreRideCapacity(ride, booking);
      }
      booking.specialRequest = {
        ...booking.specialRequest,
        status: booking.specialRequest?.status || 'none',
      };
    }

    booking.status = nextStatus;

    await Promise.all([ride.save(), booking.save()]);

    const passenger = await User.findById(booking.passengerId).select('email name');

    void sendBookingStatusUpdatedEmail({
      booking,
      ride: {
        ...ride.toObject(),
        from: ride?.from?.name || '-',
        to: ride?.to?.name || '-',
      },
      passenger,
    }).catch((error) => {
      console.error('Invio email stato prenotazione fallito', {
        bookingId: booking._id.toString(),
        error: error.message,
      });
    });

    return res.json(booking);
  })
);

export default router;
