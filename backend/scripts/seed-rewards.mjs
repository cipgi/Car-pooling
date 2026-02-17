import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import mongoose from 'mongoose';
import Reward from '../src/models/Reward.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const REWARDS = [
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

async function run() {
  const mongoUri = process.env.MONGODB_URI;

  if (!mongoUri) {
    throw new Error('MONGODB_URI mancante in backend/.env');
  }

  await mongoose.connect(mongoUri);

  try {
    const operations = REWARDS.map((reward) => ({
      updateOne: {
        filter: { idPremio: reward.idPremio },
        update: { $set: reward },
        upsert: true,
      },
    }));

    const result = await Reward.bulkWrite(operations, { ordered: true });
    const total = await Reward.countDocuments();

    console.log('Seed premi completato.');
    console.log(`Inseriti: ${result.upsertedCount ?? 0}`);
    console.log(`Aggiornati: ${result.modifiedCount ?? 0}`);
    console.log(`Totale documenti in rewards: ${total}`);
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((error) => {
  console.error('Errore seed premi:', error.message);
  process.exit(1);
});
