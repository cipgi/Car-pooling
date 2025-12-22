import express from 'express';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Ride from '../models/Ride.js';
import { authenticate } from '../middleware/auth.js';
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

router.post(
  '/',
  authenticate,
  requireRole('driver'),
  validate(rideCreationSchema),
  asyncHandler(async (req, res) => {
    const ride = await Ride.create({
      driverId: req.user._id,
      from: req.body.from,
      to: req.body.to,
      time: req.body.time,
      seats: req.body.seats,
      price: req.body.price,
      status: req.body.status,
    });

    return res.status(201).json(ride);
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

export default router;
