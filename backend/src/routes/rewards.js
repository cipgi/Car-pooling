import express from 'express';
import Reward from '../models/Reward.js';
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

async function ensureSeedRewards() {
  const db = Reward.db?.db;
  if (!db) {
    return;
  }

  const collections = await db
    .listCollections({ name: Reward.collection.name })
    .toArray();

  if (collections.length > 0) {
    return;
  }

  await Reward.insertMany(DEFAULT_REWARDS);
}

router.get(
  '/',
  asyncHandler(async (_req, res) => {
    await ensureSeedRewards();
    const rewards = await Reward.find({}).sort({ crediti: 1, nomePremio: 1 });
    return res.json({
      items: rewards.map(toRewardDto),
    });
  })
);

export default router;
