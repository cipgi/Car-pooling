const express = require('express');
const { celebrate, Joi, Segments } = require('celebrate');
const Message = require('../models/Message');
const auth = require('../middleware/auth');

const router = express.Router();

router.post(
  '/',
  auth,
  celebrate({
    [Segments.BODY]: Joi.object({
      recipient: Joi.string().hex().length(24).required(),
      content: Joi.string().required(),
      tripId: Joi.string().hex().length(24).optional(),
    }),
  }),
  async (req, res, next) => {
    try {
      const message = await Message.create({
        sender: req.user.id,
        recipient: req.body.recipient,
        content: req.body.content,
        trip: req.body.tripId,
      });

      return res.status(201).json(message);
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  '/trip/:tripId',
  auth,
  celebrate({ [Segments.PARAMS]: Joi.object({ tripId: Joi.string().hex().length(24).required() }) }),
  async (req, res, next) => {
    try {
      const messages = await Message.find({ trip: req.params.tripId })
        .populate('sender', 'name email')
        .populate('recipient', 'name email')
        .sort({ createdAt: 1 });
      return res.json(messages);
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
