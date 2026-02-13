import Review from '../models/Review.js';
import User from '../models/User.js';

export const REVIEW_SCORING_POLICY = {
  MIN_VISIBLE_REVIEW_COUNT: 3,
  RECENCY_HALF_LIFE_DAYS: 180,
  RATING_PRIOR_MEAN: 4.2,
  RATING_PRIOR_WEIGHT: 4,
  TRUST_NEUTRAL_SCORE: 0.65,
  TRUST_CONFIDENCE_REVIEWS: 10,
};

const MS_IN_DAY = 24 * 60 * 60 * 1000;

function round2(value) {
  return Number(value.toFixed(2));
}

function clamp01(value) {
  if (value < 0) {
    return 0;
  }
  if (value > 1) {
    return 1;
  }
  return value;
}

export function computeDriverAggregates(reviews, now = new Date()) {
  const publishedReviews = reviews.filter(review => review.status === 'published');
  const count = publishedReviews.length;

  if (count === 0) {
    return {
      driverRatingAvg: null,
      driverRatingCount: 0,
      driverTrustScore: REVIEW_SCORING_POLICY.TRUST_NEUTRAL_SCORE,
      ratingVisible: false,
      weightedAverageRating: null,
    };
  }

  const decayLambda = Math.log(2) / REVIEW_SCORING_POLICY.RECENCY_HALF_LIFE_DAYS;

  let weightedSum = 0;
  let totalWeight = 0;

  for (const review of publishedReviews) {
    const ageInDays = Math.max(0, (now.getTime() - new Date(review.createdAt).getTime()) / MS_IN_DAY);
    const weight = Math.exp(-decayLambda * ageInDays);
    weightedSum += review.rating * weight;
    totalWeight += weight;
  }

  const weightedAverageRating = totalWeight > 0 ? weightedSum / totalWeight : null;
  const bayesianRating =
    ((weightedAverageRating || REVIEW_SCORING_POLICY.RATING_PRIOR_MEAN) * count +
      REVIEW_SCORING_POLICY.RATING_PRIOR_MEAN * REVIEW_SCORING_POLICY.RATING_PRIOR_WEIGHT) /
    (count + REVIEW_SCORING_POLICY.RATING_PRIOR_WEIGHT);

  const ratingComponent = clamp01((bayesianRating - 1) / 4);
  const confidence = clamp01(count / REVIEW_SCORING_POLICY.TRUST_CONFIDENCE_REVIEWS);
  const trustFromData = 0.75 * ratingComponent + 0.25 * confidence;
  const driverTrustScore = round2(
    REVIEW_SCORING_POLICY.TRUST_NEUTRAL_SCORE * (1 - confidence) + trustFromData * confidence
  );

  return {
    driverRatingAvg: round2(weightedAverageRating),
    driverRatingCount: count,
    driverTrustScore,
    ratingVisible: count >= REVIEW_SCORING_POLICY.MIN_VISIBLE_REVIEW_COUNT,
    weightedAverageRating: round2(weightedAverageRating),
  };
}

export async function refreshDriverReviewAggregates(driverId, session = null) {
  const reviews = await Review.find({ revieweeId: driverId, status: 'published' })
    .select('rating createdAt status')
    .session(session)
    .lean();

  const aggregates = computeDriverAggregates(reviews);

  await User.updateOne(
    { _id: driverId },
    {
      $set: {
        driverRatingAvg: aggregates.driverRatingAvg,
        driverRatingCount: aggregates.driverRatingCount,
        driverTrustScore: aggregates.driverTrustScore,
      },
    },
    { session }
  );

  return aggregates;
}
