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
    nomePremioEn: 'Espresso coffee at the university bar',
    descrizioneEn: 'One espresso coffee at the university bar.',
    crediti: 250,
  },
  {
    idPremio: 'PREMIO-002',
    nomePremio: 'Colazione bar universita',
    descrizione: 'Colazione con caffe e brioche al bar dell universita.',
    nomePremioEn: 'Breakfast at the university bar',
    descrizioneEn: 'Breakfast with coffee and pastry at the university bar.',
    crediti: 500,
  },
  {
    idPremio: 'PREMIO-003',
    nomePremio: 'Menu ridotto mensa universita',
    descrizione: 'Un menu ridotto alla mensa dell universita.',
    nomePremioEn: 'Reduced university canteen menu',
    descrizioneEn: 'One reduced menu at the university canteen.',
    crediti: 800,
  },
  {
    idPremio: 'PREMIO-004',
    nomePremio: 'Menu intero bar universita',
    descrizione: 'Un menu intero al bar dell universita.',
    nomePremioEn: 'Full menu at the university bar',
    descrizioneEn: 'One full menu at the university bar.',
    crediti: 1400,
  },
  {
    idPremio: 'PREMIO-005',
    nomePremio: 'Carta fotocopiatrice',
    descrizione: 'Carta per macchina fotocopiatrice. Rivolgiti al FrontOffice di Bup o Buc',
    nomePremioEn: 'Photocopier paper',
    descrizioneEn: 'Paper for photocopier. Contact the Bup or Buc FrontOffice.',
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

const TIER_LEVELS = [
  {
    key: 'bronze',
    nameIt: 'Bronzo',
    nameEn: 'Bronze',
    threshold: 700,
    bonusPoints: 50,
    claimedField: 'bronzeClaimedAt',
  },
  {
    key: 'silver',
    nameIt: 'Argento',
    nameEn: 'Silver',
    threshold: 2000,
    bonusPoints: 200,
    claimedField: 'silverClaimedAt',
  },
  {
    key: 'gold',
    nameIt: 'Oro',
    nameEn: 'Gold',
    threshold: 4500,
    bonusPoints: 500,
    claimedField: 'goldClaimedAt',
  },
];
const BASE_TIER = { key: 'base', nameIt: 'Base', nameEn: 'Base', threshold: 0 };
const MAX_TIER_THRESHOLD = TIER_LEVELS[TIER_LEVELS.length - 1].threshold;

function resolveLanguage(req) {
  const direct = String(req?.headers?.['x-app-language'] || '').toLowerCase().trim();
  if (direct.startsWith('en')) {
    return 'en';
  }
  if (direct.startsWith('it')) {
    return 'it';
  }

  const acceptLanguage = String(req?.headers?.['accept-language'] || '').toLowerCase();
  return acceptLanguage.startsWith('en') ? 'en' : 'it';
}

function localize(language, itText, enText) {
  return language === 'en' ? enText : itText;
}

function getTierName(level, language) {
  if (!level) {
    return language === 'en' ? 'Base' : 'Base';
  }
  return localize(language, level.nameIt || level.nameEn || level.key, level.nameEn || level.nameIt || level.key);
}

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
  return reached || BASE_TIER;
}

function buildTierProgress(totalAccumulatedPoints, user, language = 'it') {
  const total = toNonNegativeNumber(totalAccumulatedPoints);
  const tierBonuses = user?.rewardTierBonuses || {};

  const tiers = TIER_LEVELS.map(level => {
    const claimedAt = tierBonuses[level.claimedField] || null;
    const achieved = total >= level.threshold;
    const claimed = Boolean(claimedAt);
    const claimable = achieved && !claimed;
    return {
      key: level.key,
      name: getTierName(level, language),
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
    currentTier: getTierName(currentTier, language),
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

const toRewardDto = (reward, language = 'it') => {
  const credits = Number(reward.crediti || 0);
  const localizedTitle = localize(
    language,
    reward.nomePremio,
    reward.nomePremioEn || reward.nomePremio
  );
  const localizedDescription = localize(
    language,
    reward.descrizione,
    reward.descrizioneEn || reward.descrizione
  );
  return {
    id: reward._id?.toString() || reward.id,
    idPremio: reward.idPremio,
    nomePremio: reward.nomePremio,
    nomePremioEn: reward.nomePremioEn || reward.nomePremio,
    descrizione: reward.descrizione,
    descrizioneEn: reward.descrizioneEn || reward.descrizione,
    crediti: credits,
    title: localizedTitle,
    description: localizedDescription,
    pointsRequired: credits,
    cost: `${credits} pt`,
  };
};

const toTransactionDto = (transaction, language = 'it') => {
  const rewardDoc = transaction?.reward && typeof transaction.reward === 'object'
    ? transaction.reward
    : null;
  const rewardNameIt = rewardDoc?.nomePremio || transaction.rewardName;
  const rewardNameEn = rewardDoc?.nomePremioEn || transaction.rewardNameEn || rewardNameIt;

  return {
    id: transaction._id?.toString(),
    transactionId: transaction.transactionId,
    user: {
      id: transaction.user?.toString?.() || transaction.user,
      name: transaction.userName,
      email: transaction.userEmail,
    },
    reward: {
      id: rewardDoc?._id?.toString?.() || transaction.reward?.toString?.() || transaction.reward,
      idPremio: rewardDoc?.idPremio || transaction.rewardIdPremio,
      name: localize(language, rewardNameIt, rewardNameEn),
      nameIt: rewardNameIt,
      nameEn: rewardNameEn,
    },
    pointsSpent: Number(transaction.pointsSpent || 0),
    balanceAfter: Number(transaction.balanceAfter || 0),
    createdAt: transaction.createdAt,
  };
};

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
        userName: user.name || user.email || 'User',
        reward: reward._id,
        rewardIdPremio: reward.idPremio,
        rewardName: reward.nomePremio,
        rewardNameEn: reward.nomePremioEn || reward.nomePremio,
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
    const language = resolveLanguage(req);
    await ensureSeedRewards();
    const [{ user: normalizedUser, balance, lifetimePoints }, rewards, history] = await Promise.all([
      ensureUserRewardState(req.user),
      Reward.find({}).sort({ crediti: 1, nomePremio: 1 }),
      RewardTransaction.find({ user: req.user._id })
        .populate('reward', 'idPremio nomePremio nomePremioEn')
        .sort({ createdAt: -1 })
        .limit(20),
    ]);
    const tierProgress = buildTierProgress(lifetimePoints, normalizedUser, language);

    return res.json({
      balance,
      status: tierProgress.currentTier,
      historyLink: localize(language, 'Vedi storico', 'View history'),
      items: rewards.map(item => toRewardDto(item, language)),
      history: history.map(item => toTransactionDto(item, language)),
      tierProgress,
    });
  })
);

router.post(
  '/redeem',
  authenticate,
  validate(redeemRewardSchema),
  asyncHandler(async (req, res) => {
    const language = resolveLanguage(req);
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
      return res.status(404).json({ message: localize(language, 'Premio non trovato', 'Reward not found') });
    }

    const pointsRequired = Number(reward.crediti || 0);
    if (!Number.isFinite(pointsRequired) || pointsRequired <= 0) {
      return res.status(400).json({ message: localize(language, 'Premio non valido', 'Invalid reward') });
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
      return res.status(409).json({
        message: localize(language, 'Punti insufficienti per riscattare il premio', 'Insufficient points to redeem this reward'),
      });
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

    const tierProgress = buildTierProgress(lifetimePoints, updatedUser, language);

    return res.status(201).json({
      message: localize(language, 'Premio riscattato con successo', 'Reward redeemed successfully'),
      balance: balanceAfter,
      status: tierProgress.currentTier,
      transaction: toTransactionDto(transaction, language),
      tierProgress,
    });
  })
);

router.post(
  '/tier-bonus/redeem',
  authenticate,
  validate(redeemTierBonusSchema),
  asyncHandler(async (req, res) => {
    const language = resolveLanguage(req);
    const requestedTier = req.body.tier;
    const tier = TIER_LEVELS.find(level => level.key === requestedTier);

    if (!tier) {
      return res.status(400).json({ message: localize(language, 'Tier non valido', 'Invalid tier') });
    }
    const tierName = getTierName(tier, language);

    const { lifetimePoints } = await ensureUserRewardState(req.user);
    const claimFieldPath = `rewardTierBonuses.${tier.claimedField}`;

    if (lifetimePoints < tier.threshold) {
      return res.status(409).json({
        message: localize(
          language,
          `Tier ${tierName} non ancora raggiunto`,
          `Tier ${tierName} not reached yet`
        ),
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
        return res.status(404).json({ message: localize(language, 'Utente non trovato', 'User not found') });
      }

      const alreadyClaimed = Boolean(currentUser.rewardTierBonuses?.[tier.claimedField]);
      if (alreadyClaimed) {
        return res.status(409).json({
          message: localize(
            language,
            `Bonus tier ${tierName} già riscattato`,
            `Tier bonus ${tierName} already redeemed`
          ),
        });
      }

      if (toNonNegativeNumber(currentUser.rewardLifetimePoints) < tier.threshold) {
        return res.status(409).json({
          message: localize(
            language,
            `Tier ${tierName} non ancora raggiunto`,
            `Tier ${tierName} not reached yet`
          ),
        });
      }

      return res.status(409).json({
        message: localize(language, 'Impossibile riscattare il bonus tier', 'Unable to redeem tier bonus'),
      });
    }

    const totalAccumulatedPoints = toNonNegativeNumber(updatedUser.rewardLifetimePoints);
    const tierProgress = buildTierProgress(totalAccumulatedPoints, updatedUser, language);
    const balance = toNonNegativeNumber(updatedUser.rewardBalance);

    return res.status(200).json({
      message: localize(
        language,
        `Complimenti! Hai raggiunto il livello ${tierName} e ricevuto ${tier.bonusPoints} punti bonus.`,
        `Great! You reached ${tierName} and received ${tier.bonusPoints} bonus points.`
      ),
      balance,
      status: tierProgress.currentTier,
      tierBonus: {
        key: tier.key,
        name: tierName,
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
    const language = resolveLanguage(req);
    const { user: normalizedUser, balance, lifetimePoints } = await ensureUserRewardState(req.user);
    const limit = Number(req.query.limit || 50);
    const history = await RewardTransaction.find({ user: req.user._id })
      .populate('reward', 'idPremio nomePremio nomePremioEn')
      .sort({ createdAt: -1 })
      .limit(limit);
    const tierProgress = buildTierProgress(lifetimePoints, normalizedUser, language);

    return res.json({
      balance,
      status: tierProgress.currentTier,
      items: history.map(item => toTransactionDto(item, language)),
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
    const language = resolveLanguage(req);
    const limit = Number(req.query.limit || 50);
    const transactions = await RewardTransaction.find({})
      .populate('reward', 'idPremio nomePremio nomePremioEn')
      .sort({ createdAt: -1 })
      .limit(limit);

    return res.json({
      items: transactions.map(item => toTransactionDto(item, language)),
    });
  })
);

export default router;
