const express = require('express');
const { celebrate, Joi, Segments } = require('celebrate');
const Reward = require('../models/Reward');
const auth = require('../middleware/auth');

const router = express.Router();

const getOrCreateReward = async (userId) => {
  const existing = await Reward.findOne({ user: userId });
  if (existing) return existing;
  return Reward.create({ user: userId, points: 0 });
};

router.get('/', auth, async (req, res, next) => {
  try {
    const reward = await getOrCreateReward(req.user.id);
    return res.json(reward);
  } catch (error) {
    return next(error);
  }
});

router.post(
  '/earn',
  auth,
  celebrate({
    [Segments.BODY]: Joi.object({
      points: Joi.number().integer().min(1).required(),
      description: Joi.string().allow('', null),
    }),
  }),
  async (req, res, next) => {
    try {
      const reward = await getOrCreateReward(req.user.id);
      reward.points += req.body.points;
      if (req.body.description) {
        reward.description = req.body.description;
      }
      await reward.save();
      return res.json(reward);
    } catch (error) {
      return next(error);
    }
  }
);

module.exports = router;
