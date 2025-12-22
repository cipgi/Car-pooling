const express = require('express');
const jwt = require('jsonwebtoken');
const { celebrate, Joi, Segments } = require('celebrate');
const User = require('../models/User');

const router = express.Router();

const signToken = (user) =>
  jwt.sign({ id: user._id, email: user.email }, process.env.JWT_SECRET || 'changeme', {
    expiresIn: '7d',
  });

router.post(
  '/register',
  celebrate({
    [Segments.BODY]: Joi.object({
      name: Joi.string().min(2).required(),
      email: Joi.string().email().required(),
      password: Joi.string().min(6).required(),
    }),
  }),
  async (req, res, next) => {
    try {
      const existingUser = await User.findOne({ email: req.body.email.toLowerCase() });
      if (existingUser) {
        return res.status(409).json({ message: 'Email già registrata' });
      }

      const user = await User.create(req.body);
      const token = signToken(user);

      return res.status(201).json({
        token,
        user: { id: user._id, name: user.name, email: user.email },
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  '/login',
  celebrate({
    [Segments.BODY]: Joi.object({
      email: Joi.string().email().required(),
      password: Joi.string().required(),
    }),
  }),
  async (req, res, next) => {
    try {
      const user = await User.findOne({ email: req.body.email.toLowerCase() });
      if (!user) {
        return res.status(401).json({ message: 'Credenziali non valide' });
      }

      const isValid = await user.comparePassword(req.body.password);
      if (!isValid) {
        return res.status(401).json({ message: 'Credenziali non valide' });
      }

      const token = signToken(user);
      return res.json({ token, user: { id: user._id, name: user.name, email: user.email } });
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
