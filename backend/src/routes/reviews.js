import express from 'express';
import mongoose from 'mongoose';
import Joi from 'joi';
import Booking from '../models/Booking.js';
import Review from '../models/Review.js';
import Ride from '../models/Ride.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { REVIEW_SCORING_POLICY, refreshDriverReviewAggregates } from '../services/reviewAggregates.js';

const router = express.Router();

const objectIdSchema = Joi.string().length(24).hex();

const createReviewSchema = Joi.object({
  bookingId: objectIdSchema.required(),
  rating: Joi.number().integer().min(1).max(5).required(),
  comment: Joi.string().trim().max(4000).allow('').default(''),
});

const driverReviewsParamsSchema = Joi.object({
  driverId: objectIdSchema.required(),
});

const paginationSchema = Joi.object({
  page: Joi.number().integer().min(1).default(1),
  limit: Joi.number().integer().min(1).max(50).default(10),
});

const flagReviewSchema = Joi.object({
  reason: Joi.string().trim().max(500).allow('').default(''),
});

const moderationSchema = Joi.object({
  status: Joi.string().valid('published', 'flagged', 'removed', 'pending').required(),
  moderationReason: Joi.string().trim().max(500).allow('').default(''),
});

const reviewIdParamsSchema = Joi.object({
  id: objectIdSchema.required(),
});

async function withReviewAggregateSync(work) {
  let session;

  try {
    session = await mongoose.startSession();
    let payload;
    await session.withTransaction(async () => {
      payload = await work(session);
    });
    return payload;
  } catch (error) {
    if (!session) {
      throw error;
    }

    const isTransactionUnsupported =
      error?.codeName === 'IllegalOperation' ||
      String(error?.message || '').includes('Transaction numbers are only allowed on a replica set member');

    if (!isTransactionUnsupported) {
      throw error;
    }

    return work(null);
  } finally {
    await session?.endSession();
  }
}

function toReviewDto(review) {
  return {
    id: review._id?.toString(),
    rideId: review.rideId?.toString?.() || review.rideId,
    bookingId: review.bookingId?.toString?.() || review.bookingId,
    reviewer: review.reviewerId
      ? {
          id: review.reviewerId._id?.toString?.() || review.reviewerId.toString?.() || review.reviewerId,
          name: review.reviewerId.name,
          role: review.reviewerId.role,
        }
      : undefined,
    reviewerId: review.reviewerId?._id ? undefined : review.reviewerId?.toString?.() || review.reviewerId,
    revieweeId: review.revieweeId?.toString?.() || review.revieweeId,
    rating: review.rating,
    comment: review.comment,
    status: review.status,
    moderationReason: review.moderationReason || null,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

router.post(
  '/',
  authenticate,
  validate(createReviewSchema),
  asyncHandler(async (req, res) => {
    const booking = await Booking.findById(req.body.bookingId).select('_id ride passengerId driverId status');

    if (!booking) {
      return res.status(404).json({ message: 'Prenotazione non trovata' });
    }

    if (booking.passengerId.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Puoi recensire solo prenotazioni di cui sei passeggero' });
    }

    const ride = await Ride.findById(booking.ride).select('_id status driverId');

    if (!ride) {
      return res.status(404).json({ message: 'Corsa associata non trovata' });
    }

    if (ride.status !== 'completed') {
      return res.status(409).json({ message: 'Recensione consentita solo a viaggio completato' });
    }

    const existingReview = await Review.findOne({ bookingId: booking._id, reviewerId: req.user._id }).select('_id');

    if (existingReview) {
      return res.status(409).json({ message: 'Recensione già presente per questa prenotazione' });
    }

    try {
      const review = await withReviewAggregateSync(async session => {
        const [createdReview] = await Review.create(
          [
            {
              rideId: booking.ride,
              bookingId: booking._id,
              reviewerId: req.user._id,
              revieweeId: ride.driverId,
              rating: req.body.rating,
              comment: req.body.comment,
              status: 'published',
            },
          ],
          session ? { session } : undefined
        );

        await refreshDriverReviewAggregates(ride.driverId, session);
        return createdReview;
      });

      return res.status(201).json({ review: toReviewDto(review) });
    } catch (error) {
      if (error?.code === 11000) {
        return res.status(409).json({ message: 'Recensione già presente per questa prenotazione' });
      }
      throw error;
    }
  })
);

router.get(
  '/driver/:driverId',
  validate(driverReviewsParamsSchema, 'params'),
  validate(paginationSchema, 'query'),
  asyncHandler(async (req, res) => {
    const page = Number(req.query.page);
    const limit = Number(req.query.limit);
    const skip = (page - 1) * limit;

    const [total, reviews, driver] = await Promise.all([
      Review.countDocuments({ revieweeId: req.params.driverId, status: 'published' }),
      Review.find({ revieweeId: req.params.driverId, status: 'published' })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate('reviewerId', 'name role'),
      User.findById(req.params.driverId).select('driverRatingAvg driverRatingCount driverTrustScore').lean(),
    ]);

    const totalPages = total === 0 ? 0 : Math.ceil(total / limit);

    return res.json({
      items: reviews.map(toReviewDto),
      pagination: { page, limit, total, totalPages },
      summary: {
        totalReviews: total,
        averageRating:
          (driver?.driverRatingCount || 0) >= REVIEW_SCORING_POLICY.MIN_VISIBLE_REVIEW_COUNT
            ? driver?.driverRatingAvg || null
            : null,
        averageRatingVisible: (driver?.driverRatingCount || 0) >= REVIEW_SCORING_POLICY.MIN_VISIBLE_REVIEW_COUNT,
        trustScore: driver?.driverTrustScore ?? REVIEW_SCORING_POLICY.TRUST_NEUTRAL_SCORE,
      },
    });
  })
);

router.get(
  '/mine',
  authenticate,
  asyncHandler(async (req, res) => {
    const [given, received] = await Promise.all([
      Review.find({ reviewerId: req.user._id }).sort({ createdAt: -1 }),
      Review.find({ revieweeId: req.user._id })
        .sort({ createdAt: -1 })
        .populate('reviewerId', 'name role'),
    ]);

    return res.json({
      given: given.map(toReviewDto),
      received: received.map(toReviewDto),
    });
  })
);

router.post(
  '/:id/flag',
  authenticate,
  validate(reviewIdParamsSchema, 'params'),
  validate(flagReviewSchema),
  asyncHandler(async (req, res) => {
    const review = await Review.findById(req.params.id);

    if (!review) {
      return res.status(404).json({ message: 'Recensione non trovata' });
    }

    if (review.status === 'removed') {
      return res.status(409).json({ message: 'Recensione già rimossa' });
    }

    if (review.status === 'flagged') {
      return res.status(409).json({ message: 'Recensione già segnalata' });
    }

    review.status = 'flagged';
    review.moderationReason = req.body.reason || 'Segnalata da un utente';
    await review.save();

    return res.json({ review: toReviewDto(review) });
  })
);

router.patch(
  '/:id/moderation',
  authenticate,
  requireRole('admin'),
  validate(reviewIdParamsSchema, 'params'),
  validate(moderationSchema),
  asyncHandler(async (req, res) => {
    const review = await Review.findById(req.params.id);

    if (!review) {
      return res.status(404).json({ message: 'Recensione non trovata' });
    }

    if (review.status === req.body.status && (review.moderationReason || '') === req.body.moderationReason) {
      return res.status(409).json({ message: 'Nessuna modifica di moderazione da applicare' });
    }

    await withReviewAggregateSync(async session => {
      review.status = req.body.status;
      review.moderationReason = req.body.moderationReason || null;
      await review.save(session ? { session } : undefined);
      await refreshDriverReviewAggregates(review.revieweeId, session);
    });

    return res.json({ review: toReviewDto(review) });
  })
);

export default router;
