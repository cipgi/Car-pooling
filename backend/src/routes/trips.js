const express = require('express');
const { celebrate, Joi, Segments } = require('celebrate');
const Trip = require('../models/Trip');
const auth = require('../middleware/auth');

const router = express.Router();

router.post(
  '/',
  auth,
  celebrate({
    [Segments.BODY]: Joi.object({
      origin: Joi.string().required(),
      destination: Joi.string().required(),
      departureTime: Joi.date().iso().required(),
      seatsAvailable: Joi.number().integer().min(1).required(),
      price: Joi.number().min(0).required(),
      notes: Joi.string().allow('', null),
    }),
  }),
  async (req, res, next) => {
    try {
      const trip = await Trip.create({ ...req.body, driver: req.user.id });
      return res.status(201).json(trip);
    } catch (error) {
      return next(error);
    }
  }
);

router.get('/', auth, async (req, res, next) => {
  try {
    const trips = await Trip.find().populate('driver', 'name email');
    return res.json(trips);
  } catch (error) {
    return next(error);
  }
});

router.get(
  '/:id',
  auth,
  celebrate({ [Segments.PARAMS]: Joi.object({ id: Joi.string().hex().length(24).required() }) }),
  async (req, res, next) => {
    try {
      const trip = await Trip.findById(req.params.id).populate('driver', 'name email');
      if (!trip) {
        return res.status(404).json({ message: 'Viaggio non trovato' });
      }
      return res.json(trip);
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
