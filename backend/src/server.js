import express from 'express';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { MONGODB_URI, PORT } from './config.js';
import authRoutes from './routes/auth.js';
import bookingRoutes from './routes/bookings.js';
import rewardsRoutes from './routes/rewards.js';
import rideRoutes from './routes/rides.js';
import swaggerDocument from './swagger.js';

async function start() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json());

  await mongoose.connect(MONGODB_URI);
  console.log('Connessione a MongoDB riuscita');

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', mock: false });
  });

  app.use('/auth', authRoutes);
  app.use('/rides', rideRoutes);
  app.use('/bookings', bookingRoutes);
  app.use('/rewards', rewardsRoutes);

  app.use((req, res) => {
    res.status(404).json({ message: 'Risorsa non trovata' });
  });

  app.use((err, req, res, _next) => {
    console.error(err);
    res.status(500).json({ message: 'Errore interno del server' });
  });

  app.listen(PORT, () => {
    console.log(`Server avviato sulla porta ${PORT}`);
  });
}

start().catch((error) => {
  console.error('Errore durante l\'avvio del server', error);
  process.exit(1);
});
