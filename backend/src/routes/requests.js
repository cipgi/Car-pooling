const express = require('express');
const { celebrate, Joi, Segments } = require('celebrate');
const RideRequest = require('../models/RideRequest');
const Trip = require('../models/Trip');
const auth = require('../middleware/auth');

const router = express.Router();

router.post(
  '/',
  auth,
  celebrate({
    [Segments.BODY]: Joi.object({
      tripId: Joi.string().hex().length(24).required(),
      seats: Joi.number().integer().min(1).required(),
      note: Joi.string().allow('', null),
    }),
  }),
  async (req, res, next) => {
    try {
      const trip = await Trip.findById(req.body.tripId);
      if (!trip) {
        return res.status(404).json({ message: 'Viaggio non trovato' });
      }

      const request = await RideRequest.create({
        trip: req.body.tripId,
        passenger: req.user.id,
        seats: req.body.seats,
        note: req.body.note,
      });

      return res.status(201).json(request);
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  '/:id/status',
  auth,
  celebrate({
    [Segments.PARAMS]: Joi.object({ id: Joi.string().hex().length(24).required() }),
    [Segments.BODY]: Joi.object({ status: Joi.string().valid('approved', 'rejected').required() }),
  }),
  async (req, res, next) => {
    try {
      const request = await RideRequest.findByIdAndUpdate(
        req.params.id,
        { status: req.body.status },
        { new: true }
      );

      if (!request) {
        return res.status(404).json({ message: 'Richiesta non trovata' });
      }

      return res.json(request);
    } catch (error) {
      return next(error);
    }
  }
);

router.get('/', auth, async (req, res, next) => {
  try {
    const requests = await RideRequest.find({ passenger: req.user.id })
      .populate('trip')
      .populate('passenger', 'name email');
    return res.json(requests);
  } catch (error) {
    return next(error);
  }
});

module.exports = router;
