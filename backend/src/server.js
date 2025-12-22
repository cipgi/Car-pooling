import express from 'express';
import mongoose from 'mongoose';
import { MONGODB_URI, PORT } from './config.js';
import authRoutes from './routes/auth.js';
import bookingRoutes from './routes/bookings.js';
import rideRoutes from './routes/rides.js';
import swaggerUi from 'swagger-ui-express';
import swaggerDocument from './swagger.js';

async function start() {
  await mongoose.connect(MONGODB_URI);

  const app = express();
  app.use(express.json());

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/auth', authRoutes);
  app.use('/rides', rideRoutes);
  app.use('/bookings', bookingRoutes);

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
