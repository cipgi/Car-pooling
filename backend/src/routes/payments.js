import crypto from 'crypto';
import express from 'express';
import Joi from 'joi';
import { authenticate, requireIdentityVerified } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

const checkoutSchema = Joi.object({
  amount: Joi.number().greater(0).required(),
  currency: Joi.string().trim().uppercase().length(3).default('EUR'),
  paymentMethod: Joi.string().trim().valid('card', 'paypal', 'apple_pay', 'google_pay').required(),
  context: Joi.object({
    rideId: Joi.string().trim().required(),
    seats: Joi.number().integer().min(1).required(),
    luggage: Joi.number().integer().min(0).required(),
    specialRequest: Joi.string().allow('').max(500).default(''),
  }).required(),
});

const roundCurrency = (value) => {
  const normalized = Number(value || 0);
  return Math.max(0, Number(normalized.toFixed(2)));
};

router.post(
  '/mock/checkout',
  authenticate,
  requireIdentityVerified,
  validate(checkoutSchema),
  asyncHandler(async (req, res) => {
    const { amount, currency, paymentMethod, context } = req.body;
    const processedAmount = roundCurrency(amount);
    const now = new Date();
    const transactionId = `txn_mock_${crypto.randomUUID()}`;

    return res.status(201).json({
      message: 'Pagamento mock autorizzato con successo.',
      payment: {
        transactionId,
        provider: 'trentingo-mock-gateway',
        status: 'authorized',
        amount: processedAmount,
        currency,
        paymentMethod,
        processedAt: now.toISOString(),
      },
      context,
    });
  })
);

export default router;
