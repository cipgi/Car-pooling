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

const bookingStatusSchema = Joi.object({
  status: Joi.string().valid('confirmed', 'cancelled').required(),
});

const messageSchema = Joi.object({
  text: Joi.string().trim().min(1).max(2000).required(),
});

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
  // requireRole('passenger'), // <--- RIMOSSO: Così anche i driver possono vedere i loro viaggi da passeggero
  asyncHandler(async (req, res) => {
    
    // 1. Cerchiamo le prenotazioni e POPOLIAMO il nome dell'autista
    const bookings = await Booking.find({ passengerId: req.user._id })
      .sort({ time: 1 }) // <--- Ordinamento cronologico (dal più vicino)
      .populate('driverId', 'name'); // <--- Recuperiamo il nome dalla tabella utenti

    // 2. Formattiamo i dati per il frontend
    // Il frontend si aspetta un campo "driver" con il nome stringa
    const formattedBookings = bookings.map(b => {
      const bObj = b.toObject();
      return {
        ...bObj,
        driver: b.driverId ? b.driverId.name : 'Autista', // Nome leggibile
        driverId: b.driverId ? b.driverId._id : b.driverId // ID puro
      };
    });

    return res.json(formattedBookings);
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
      sender: req.user._id,
      text,
      timestamp: new Date(),
    });

    const populated = await message.populate('sender', 'name email');

    return res.status(201).json(populated);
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

    if (booking.status === 'cancelled') {
      return res.status(400).json({ message: 'La prenotazione è già annullata' });
    }

    const ride = await Ride.findById(booking.ride);

    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'scheduled') {
      return res.status(400).json({ message: 'La corsa non consente aggiornamenti' });
    }

    const nextStatus = req.body.status;

    if (nextStatus === 'confirmed') {
      if (booking.status === 'confirmed') {
        return res.json(booking);
      }

      if (booking.seats > ride.availableSeats()) {
        return res.status(409).json({ message: 'Posti esauriti' });
      }

      ride.passengers.push({
        passenger: booking.passengerId,
        seats: booking.seats,
        booking: booking._id,
      });
    }

    if (nextStatus === 'cancelled' && booking.status === 'confirmed') {
      ride.passengers = ride.passengers.filter(
        (passenger) => passenger.booking?.toString() !== booking._id.toString()
      );
    }

    booking.status = nextStatus;

    await Promise.all([ride.save(), booking.save()]);

    return res.json(booking);
  })
);

export default router;
