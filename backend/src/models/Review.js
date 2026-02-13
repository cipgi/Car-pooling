import mongoose from 'mongoose';

import Booking from './Booking.js';

const REVIEW_STATUSES = ['published', 'flagged', 'removed', 'pending'];

const reviewSchema = new mongoose.Schema(
  {
    rideId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
    },
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    reviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    revieweeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    rating: {
      type: Number,
      required: true,
      min: 1,
      max: 5,
    },
    comment: {
      type: String,
      trim: true,
      maxlength: 4000,
      default: '',
    },
    status: {
      type: String,
      enum: REVIEW_STATUSES,
      default: 'pending',
      required: true,
    },
    moderationReason: {
      type: String,
      trim: true,
      maxlength: 500,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

reviewSchema.index({ rideId: 1, reviewerId: 1, revieweeId: 1 }, { unique: true });
reviewSchema.index({ revieweeId: 1, status: 1, createdAt: -1 });

reviewSchema.pre('validate', async function validateReviewEligibility(next) {
  if (!this.isNew && !this.isModified('bookingId') && !this.isModified('reviewerId') && !this.isModified('rideId')) {
    return next();
  }

  const booking = await Booking.findById(this.bookingId)
    .select('_id ride passengerId status')
    .lean();

  if (!booking) {
    return next(new Error('Recensione non valida: booking inesistente.'));
  }

  if (!booking.ride.equals(this.rideId)) {
    return next(new Error('Recensione non valida: booking associato a una corsa diversa.'));
  }

  if (booking.status !== 'completed') {
    return next(new Error('Recensione consentita solo con booking completato.'));
  }

  if (!booking.passengerId.equals(this.reviewerId)) {
    return next(new Error('Recensione consentita solo al passeggero effettivo della corsa.'));
  }

  return next();
});

const Review = mongoose.model('Review', reviewSchema);

export default Review;
