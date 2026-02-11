import crypto from 'crypto';
import express from 'express';
import Joi from 'joi';
import mongoose from 'mongoose';
import Reward from '../models/Reward.js';
import RewardTransaction from '../models/RewardTransaction.js';
import User from '../models/User.js';
import { authenticate } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { asyncHandler } from '../utils/asyncHandler.js';

const router = express.Router();

const DEFAULT_REWARDS = [
  {
    idPremio: 'PREMIO-001',
    nomePremio: 'Caffe espresso al bar universita',
    descrizione: 'Un caffe espresso presso il bar dell universita.',
    crediti: 250,
  },
  {
    idPremio: 'PREMIO-002',
    nomePremio: 'Colazione bar universita',
    descrizione: 'Colazione con caffe e brioche al bar dell universita.',
    crediti: 500,
  },
  {
    idPremio: 'PREMIO-003',
    nomePremio: 'Menu ridotto mensa universita',
    descrizione: 'Un menu ridotto alla mensa dell universita.',
    crediti: 800,
  },
  {
    idPremio: 'PREMIO-004',
    nomePremio: 'Menu intero bar universita',
    descrizione: 'Un menu intero al bar dell universita.',
    crediti: 1400,
  },
  {
    idPremio: 'PREMIO-005',
    nomePremio: 'Carta fotocopiatrice',
    descrizione: 'Carta per macchina fotocopiatrice. Rivolgiti al FrontOffice di Bup o Buc',
    crediti: 2800,
  },
];

const redeemRewardSchema = Joi.object({
  rewardId: Joi.string().trim().required(),
});

const redeemTierBonusSchema = Joi.object({
  tier: Joi.string().trim().lowercase().valid('bronze', 'silver', 'gold').required(),
});

const historyQuerySchema = Joi.object({
  limit: Joi.number().integer().min(1).max(200).default(50),
});

const REWARD_HISTORY_LINK = 'Vedi Storico';
const TIER_LEVELS = [
  { key: 'bronze', name: 'Bronzo', threshold: 700, bonusPoints: 50, claimedField: 'bronzeClaimedAt' },
  { key: 'silver', name: 'Argento', threshold: 2000, bonusPoints: 200, claimedField: 'silverClaimedAt' },
  { key: 'gold', name: 'Oro', threshold: 4500, bonusPoints: 500, claimedField: 'goldClaimedAt' },
];
const BASE_TIER = { key: 'base', name: 'Base', threshold: 0 };
const MAX_TIER_THRESHOLD = TIER_LEVELS[TIER_LEVELS.length - 1].threshold;

function toNonNegativeNumber(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < 0) {
    return 0;
  }
  return parsed;
}

function getCurrentTier(totalAccumulatedPoints) {
  const total = toNonNegativeNumber(totalAccumulatedPoints);
  const reached = [...TIER_LEVELS].reverse().find(level => total >= level.threshold);
  return reached ? { key: reached.key, name: reached.name, threshold: reached.threshold } : BASE_TIER;
}

function buildTierProgress(totalAccumulatedPoints, user) {
  const total = toNonNegativeNumber(totalAccumulatedPoints);
  const tierBonuses = user?.rewardTierBonuses || {};

  const tiers = TIER_LEVELS.map(level => {
    const claimedAt = tierBonuses[level.claimedField] || null;
    const achieved = total >= level.threshold;
    const claimed = Boolean(claimedAt);
    const claimable = achieved && !claimed;
    return {
      key: level.key,
      name: level.name,
      threshold: level.threshold,
      bonusPoints: level.bonusPoints,
      achieved,
      claimed,
      claimable,
      claimedAt,
      remainingPoints: Math.max(level.threshold - total, 0),
    };
  });

  const currentTier = getCurrentTier(total);
  const nextTier = tiers.find(level => !level.achieved) || null;

  return {
    totalAccumulatedPoints: total,
    currentTier: currentTier.name,
    currentTierKey: currentTier.key,
    nextTier: nextTier
      ? {
          key: nextTier.key,
          name: nextTier.name,
          threshold: nextTier.threshold,
          bonusPoints: nextTier.bonusPoints,
          remainingPoints: nextTier.remainingPoints,
        }
      : null,
    pathPercent: Math.min((total / MAX_TIER_THRESHOLD) * 100, 100),
    tiers,
    claimableTiers: tiers
      .filter(level => level.claimable)
      .map(level => ({
        key: level.key,
        name: level.name,
        threshold: level.threshold,
        bonusPoints: level.bonusPoints,
      })),
  };
}

async function totalSpentPointsByUser(userId) {
  const [aggregated] = await RewardTransaction.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId) } },
    { $group: { _id: null, totalPointsSpent: { $sum: '$pointsSpent' } } },
  ]);

  return toNonNegativeNumber(aggregated?.totalPointsSpent);
}

async function ensureUserRewardState(userDoc) {
  const balance = toNonNegativeNumber(userDoc?.rewardBalance);
  let lifetimePoints = Number(userDoc?.rewardLifetimePoints);
  let normalizedUser = userDoc;

  if (!Number.isFinite(lifetimePoints) || lifetimePoints < balance || lifetimePoints < 0) {
    const spentPoints = await totalSpentPointsByUser(userDoc._id);
    lifetimePoints = Math.max(balance + spentPoints, balance, 0);

    await User.updateOne(
      { _id: userDoc._id },
      {
        $set: { rewardLifetimePoints: lifetimePoints },
      }
    );

    const reloaded = await User.findById(userDoc._id);
    if (reloaded) {
      normalizedUser = reloaded;
    }
  } else {
    lifetimePoints = toNonNegativeNumber(lifetimePoints);
  }

  return {
    user: normalizedUser,
    balance,
    lifetimePoints,
  };
}

const toRewardDto = reward => {
  const credits = Number(reward.crediti || 0);
  return {
    id: reward._id?.toString() || reward.id,
    idPremio: reward.idPremio,
    nomePremio: reward.nomePremio,
    descrizione: reward.descrizione,
    crediti: credits,
    title: reward.nomePremio,
    description: reward.descrizione,
    pointsRequired: credits,
    cost: `${credits} pt`,
  };
};

const toTransactionDto = transaction => ({
  id: transaction._id?.toString(),
  transactionId: transaction.transactionId,
  user: {
    id: transaction.user?.toString?.() || transaction.user,
    name: transaction.userName,
    email: transaction.userEmail,
  },
  reward: {
    id: transaction.reward?.toString?.() || transaction.reward,
    idPremio: transaction.rewardIdPremio,
    name: transaction.rewardName,
  },
  pointsSpent: Number(transaction.pointsSpent || 0),
  balanceAfter: Number(transaction.balanceAfter || 0),
  createdAt: transaction.createdAt,
});

function createTransactionId() {
  const datePrefix = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const suffix = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `RTX-${datePrefix}-${suffix}`;
}

async function createTransaction({ user, reward, pointsSpent, balanceAfter }) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await RewardTransaction.create({
        transactionId: createTransactionId(),
        user: user._id,
        userEmail: user.email,
        userName: user.name || user.email || 'Utente',
        reward: reward._id,
        rewardIdPremio: reward.idPremio,
        rewardName: reward.nomePremio,
        pointsSpent,
        balanceAfter,
      });
    } catch (error) {
      if (error?.code === 11000 && error?.keyPattern?.transactionId) {
        continue;
      }
      throw error;
    }
  }

  throw new Error('transaction_id_generation_failed');
}

async function ensureSeedRewards() {
  const rewardCount = await Reward.countDocuments();
  if (rewardCount > 0) {
    return;
  }

  await Reward.insertMany(DEFAULT_REWARDS);
}

router.get(
  '/',
  authenticate,
  asyncHandler(async (req, res) => {
    await ensureSeedRewards();
    const [{ user: normalizedUser, balance, lifetimePoints }, rewards, history] = await Promise.all([
      ensureUserRewardState(req.user),
      Reward.find({}).sort({ crediti: 1, nomePremio: 1 }),
      RewardTransaction.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(20),
    ]);
    const tierProgress = buildTierProgress(lifetimePoints, normalizedUser);

    return res.json({
      balance,
      status: tierProgress.currentTier,
      historyLink: REWARD_HISTORY_LINK,
      items: rewards.map(toRewardDto),
      history: history.map(toTransactionDto),
      tierProgress,
    });
  })
);

router.post(
  '/redeem',
  authenticate,
  validate(redeemRewardSchema),
  asyncHandler(async (req, res) => {
    await ensureSeedRewards();
    const { lifetimePoints } = await ensureUserRewardState(req.user);

    const { rewardId } = req.body;
    let reward = null;

    if (mongoose.Types.ObjectId.isValid(rewardId)) {
      reward = await Reward.findById(rewardId);
    }

    if (!reward) {
      reward = await Reward.findOne({ idPremio: rewardId });
    }

    if (!reward) {
      return res.status(404).json({ message: 'Premio non trovato' });
    }

    const pointsRequired = Number(reward.crediti || 0);
    if (!Number.isFinite(pointsRequired) || pointsRequired <= 0) {
      return res.status(400).json({ message: 'Premio non valido' });
    }

    const updatedUser = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        rewardBalance: { $gte: pointsRequired },
      },
      {
        $inc: { rewardBalance: -pointsRequired },
      },
      { new: true }
    );

    if (!updatedUser) {
      return res.status(409).json({ message: 'Punti insufficienti per riscattare il premio' });
    }

    const balanceAfter = toNonNegativeNumber(updatedUser.rewardBalance);
    let transaction;
    try {
      transaction = await createTransaction({
        user: updatedUser,
        reward,
        pointsSpent: pointsRequired,
        balanceAfter,
      });
    } catch (error) {
      await User.updateOne(
        { _id: req.user._id },
        { $inc: { rewardBalance: pointsRequired } }
      );
      throw error;
    }

    const tierProgress = buildTierProgress(lifetimePoints, updatedUser);

    return res.status(201).json({
      message: 'Premio riscattato con successo',
      balance: balanceAfter,
      status: tierProgress.currentTier,
      transaction: toTransactionDto(transaction),
      tierProgress,
    });
  })
);

router.post(
  '/tier-bonus/redeem',
  authenticate,
  validate(redeemTierBonusSchema),
  asyncHandler(async (req, res) => {
    const requestedTier = req.body.tier;
    const tier = TIER_LEVELS.find(level => level.key === requestedTier);

    if (!tier) {
      return res.status(400).json({ message: 'Tier non valido' });
    }

    const { lifetimePoints } = await ensureUserRewardState(req.user);
    const claimFieldPath = `rewardTierBonuses.${tier.claimedField}`;

    if (lifetimePoints < tier.threshold) {
      return res.status(409).json({
        message: `Tier ${tier.name} non ancora raggiunto`,
      });
    }

    const claimedAt = new Date();
    const updatedUser = await User.findOneAndUpdate(
      {
        _id: req.user._id,
        rewardLifetimePoints: { $gte: tier.threshold },
        [claimFieldPath]: { $exists: false },
      },
      {
        $set: { [claimFieldPath]: claimedAt },
        $inc: {
          rewardBalance: tier.bonusPoints,
          rewardLifetimePoints: tier.bonusPoints,
        },
      },
      { new: true }
    );

    if (!updatedUser) {
      const currentUser = await User.findById(req.user._id).select(
        'rewardLifetimePoints rewardTierBonuses rewardBalance'
      );

      if (!currentUser) {
        return res.status(404).json({ message: 'Utente non trovato' });
      }

      const alreadyClaimed = Boolean(currentUser.rewardTierBonuses?.[tier.claimedField]);
      if (alreadyClaimed) {
        return res.status(409).json({
          message: `Bonus tier ${tier.name} già riscattato`,
        });
      }

      if (toNonNegativeNumber(currentUser.rewardLifetimePoints) < tier.threshold) {
        return res.status(409).json({
          message: `Tier ${tier.name} non ancora raggiunto`,
        });
      }

      return res.status(409).json({ message: 'Impossibile riscattare il bonus tier' });
    }

    const totalAccumulatedPoints = toNonNegativeNumber(updatedUser.rewardLifetimePoints);
    const tierProgress = buildTierProgress(totalAccumulatedPoints, updatedUser);
    const balance = toNonNegativeNumber(updatedUser.rewardBalance);

    return res.status(200).json({
      message: `Complimenti! Hai raggiunto il livello ${tier.name} e ricevuto ${tier.bonusPoints} punti bonus.`,
      balance,
      status: tierProgress.currentTier,
      tierBonus: {
        key: tier.key,
        name: tier.name,
        bonusPoints: tier.bonusPoints,
        claimedAt,
      },
      tierProgress,
    });
  })
);

router.get(
  '/history',
  authenticate,
  validate(historyQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const { user: normalizedUser, balance, lifetimePoints } = await ensureUserRewardState(req.user);
    const limit = Number(req.query.limit || 50);
    const history = await RewardTransaction.find({ user: req.user._id })
      .sort({ createdAt: -1 })
      .limit(limit);
    const tierProgress = buildTierProgress(lifetimePoints, normalizedUser);

    return res.json({
      balance,
      status: tierProgress.currentTier,
      items: history.map(toTransactionDto),
      tierProgress,
    });
  })
);

router.get(
  '/transactions',
  authenticate,
  requireRole('admin'),
  validate(historyQuerySchema, 'query'),
  asyncHandler(async (req, res) => {
    const limit = Number(req.query.limit || 50);
    const transactions = await RewardTransaction.find({})
      .sort({ createdAt: -1 })
      .limit(limit);

    return res.json({
      items: transactions.map(toTransactionDto),
    });
  })
);

export default router;
