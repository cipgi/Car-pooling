import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Ride from '../models/Ride.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

const bookingStatusSchema = Joi.object({
  status: Joi.string().valid('confirmed', 'cancelled').required(),
});

router.get(
  '/mine',
  authenticate,
  requireRole('passenger'),
  asyncHandler(async (req, res) => {
    const bookings = await Booking.find({ passengerId: req.user._id }).sort({ createdAt: -1 });
    return res.json(bookings);
  })
);

router.patch(
  '/:bookingId/status',
  authenticate,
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
