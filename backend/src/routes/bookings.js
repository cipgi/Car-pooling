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
import { sendBookingStatusUpdatedEmail } from '../services/notifications.js';

const router = express.Router();

const bookingStatusSchema = Joi.object({
  status: Joi.string().valid('confirmed', 'cancelled').required(),
});

const messageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
});

const driverSpecialRequestDecisionSchema = Joi.object({
  decision: Joi.string().valid('accept', 'reject', 'accept_with_surcharge').required(),
  reason: Joi.string().trim().allow('').max(500).default(''),
  surchargeAmount: Joi.number().min(0).optional(),
});

const passengerSpecialRequestResponseSchema = Joi.object({
  accept: Joi.boolean().required(),
});

function roundCurrency(value) {
  const normalized = Number(value || 0);
  return Math.max(0, Number(normalized.toFixed(2)));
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
  return null;
}

async function markRideCompletedIfPast(ride) {
  if (!ride) {
    return null;
  }

  if (ride.status === 'scheduled' && new Date(ride.time).getTime() <= Date.now()) {
    ride.status = 'completed';
    await ride.save();
  }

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

    const bookings = await Booking.find({ passengerId: req.user._id })
      .sort({ time: 1 })
      .populate('driverId')
      .populate('ride');

    const formattedBookings = bookings.map((booking) => {
      const bookingObject = booking.toObject();
      return {
        ...bookingObject,
        driver: booking.driverId ? booking.driverId.name : 'Autista',
        driverId: booking.driverId ? booking.driverId._id : booking.driverId,
      };
    });

    return res.json(formattedBookings);
  })
);

router.get(
  '/chat-targets',
  authenticate,
  requireIdentityVerified,
  asyncHandler(async (req, res) => {
    const bookings = await Booking.find({
      $or: [{ passengerId: req.user._id }, { driverId: req.user._id }],
      status: { $ne: 'cancelled' },
    })
      .sort({ time: -1 })
      .populate('ride', '_id from to time status startedAt completedAt')
      .populate('driverId', 'name')
      .populate('passengerId', 'name');

    const items = bookings.map((booking) => {
      const bookingObj = booking.toObject();
      const ride = bookingObj.ride || {};
      const isDriver = String(bookingObj.driverId?._id || bookingObj.driverId) === String(req.user._id);
      const fromName = bookingObj?.from?.name || ride?.from?.name || 'Partenza';
      const toName = bookingObj?.to?.name || ride?.to?.name || 'Destinazione';

      return {
        id: bookingObj._id?.toString() || bookingObj.id,
        bookingId: bookingObj._id?.toString() || bookingObj.id,
        rideId: ride?._id?.toString() || bookingObj.ride?.toString?.() || bookingObj.ride,
        rideStatus: ride?.status || null,
        rideTime: ride?.time || bookingObj.time,
        rideStartedAt: ride?.startedAt || null,
        rideCompletedAt: ride?.completedAt || null,
        bookingStatus: bookingObj.status,
        specialRequestStatus: bookingObj?.specialRequest?.status || 'none',
        specialRequestText: bookingObj?.specialRequest?.text || '',
        from: fromName,
        to: toName,
        roleForCurrentUser: isDriver ? 'driver' : 'passenger',
        driver: {
          id: bookingObj.driverId?._id?.toString() || bookingObj.driverId?.toString?.() || bookingObj.driverId,
          name: bookingObj.driverId?.name || 'Autista',
        },
        passenger: {
          id: bookingObj.passengerId?._id?.toString() || bookingObj.passengerId?.toString?.() || bookingObj.passengerId,
          name: bookingObj.passengerId?.name || 'Passeggero',
        },
      };
    });

    return res.json({ items });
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
      .populate('sender', 'name email');

    return res.json(messages);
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
      channel: 'private',
      sender: req.user._id,
      text,
      type: 'chat',
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'name email');

    return res.status(201).json(populated);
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
    const { decision, reason, surchargeAmount } = req.body;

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

    if (decision === 'accept_with_surcharge' && (!Number.isFinite(Number(surchargeAmount)) || Number(surchargeAmount) <= 0)) {
      return res.status(400).json({ message: 'Inserisci un sovrapprezzo valido maggiore di 0' });
    }

    const now = new Date();

    if (decision === 'accept') {
      const reserveResult = reserveRideCapacity(ride, booking);
      if (!reserveResult.ok) {
        return res.status(409).json({ message: reserveResult.message });
      }

      booking.status = 'confirmed';
      booking.specialRequest.status = 'accepted';
      booking.specialRequest.driverResponseReason = reason || '';
      booking.specialRequest.surchargeAmount = 0;
      booking.specialRequest.driverDecisionAt = now;

      booking.pricing.specialRequestSurchargeAmount = 0;
      booking.pricing.totalAmount = roundCurrency(
        Number(booking.pricing.baseAmount || 0) + Number(booking.pricing.luggageSurchargeAmount || 0)
      );
      booking.price = booking.pricing.totalAmount;

      await Promise.all([ride.save(), booking.save()]);

      await Message.create({
        ride: ride._id,
        booking: booking._id,
        channel: 'private',
        sender: req.user._id,
        type: 'special_request_driver_decision',
        text: 'Richiesta speciale accettata dal driver.',
        metadata: {
          bookingId: booking._id,
          decision: 'accepted',
          reason: reason || '',
          surchargeAmount: 0,
        },
        timestamp: now,
      });

      return res.json({ message: 'Richiesta speciale accettata', booking });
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
        channel: 'private',
        sender: req.user._id,
        type: 'special_request_driver_decision',
        text: `Richiesta speciale rifiutata dal driver: ${reason}`,
        metadata: {
          bookingId: booking._id,
          decision: 'rejected',
          reason,
          surchargeAmount: 0,
        },
        timestamp: now,
      });

      return res.json({ message: 'Richiesta speciale rifiutata', booking });
    }

    const roundedSurcharge = roundCurrency(surchargeAmount);
    booking.status = 'pending_special_request';
    booking.specialRequest.status = 'surcharge_proposed';
    booking.specialRequest.driverResponseReason = reason || '';
    booking.specialRequest.surchargeAmount = roundedSurcharge;
    booking.specialRequest.driverDecisionAt = now;

    booking.pricing.specialRequestSurchargeAmount = roundedSurcharge;
    booking.pricing.totalAmount = roundCurrency(
      Number(booking.pricing.baseAmount || 0) +
      Number(booking.pricing.luggageSurchargeAmount || 0) +
      roundedSurcharge
    );
    booking.price = booking.pricing.totalAmount;

    await booking.save();

    await Message.create({
      ride: ride._id,
      booking: booking._id,
      channel: 'private',
      sender: req.user._id,
      type: 'special_request_driver_decision',
      text: `Richiesta speciale accettata con sovrapprezzo di €${roundedSurcharge.toFixed(2)}.`,
      metadata: {
        bookingId: booking._id,
        decision: 'surcharge_proposed',
        reason: reason || '',
        surchargeAmount: roundedSurcharge,
      },
      timestamp: now,
    });

    return res.json({ message: 'Sovrapprezzo proposto al passeggero', booking });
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
        channel: 'private',
        sender: req.user._id,
        type: 'special_request_passenger_decision',
        text: 'Sovrapprezzo accettato dal passeggero. Prenotazione confermata.',
        metadata: {
          bookingId: booking._id,
          decision: 'surcharge_accepted',
          surchargeAmount: booking.specialRequest?.surchargeAmount || 0,
        },
        timestamp: now,
      });

      return res.json({ message: 'Sovrapprezzo accettato. Prenotazione confermata.', booking });
    }

    booking.status = 'cancelled';
    booking.specialRequest.status = 'surcharge_rejected';
    booking.specialRequest.passengerDecisionAt = now;

    await booking.save();

    await Message.create({
      ride: ride._id,
      booking: booking._id,
      channel: 'private',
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
