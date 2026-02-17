import express from 'express';
import mongoose from 'mongoose';
import swaggerUi from 'swagger-ui-express';
import { MONGODB_URI, PORT } from './config.js';
import authRoutes from './routes/auth.js';
import bookingRoutes from './routes/bookings.js';
import reportRoutes from './routes/reports.js';
import rewardsRoutes from './routes/rewards.js';
import rideRoutes from './routes/rides.js';
import reviewRoutes from './routes/reviews.js';
import paymentRoutes from './routes/payments.js';
import swaggerDocument from './swagger.js';
import cors from 'cors';

async function start() {
  const app = express();
  app.set('trust proxy', true);
  app.use(cors());  
  app.use((req, res, next) => {
    const origin = req.headers.origin || '*';
    res.header('Access-Control-Allow-Origin', origin);
    res.header('Vary', 'Origin');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization, X-App-Language');
    res.header('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  });
  app.use(express.json({ limit: '20mb' }));

  await mongoose.connect(MONGODB_URI);
  console.log('Connessione a MongoDB riuscita');

  app.use('/docs', swaggerUi.serve, swaggerUi.setup(swaggerDocument));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', mock: false });
  });

  app.use('/auth', authRoutes);
  app.use('/rides', rideRoutes);
  app.use('/bookings', bookingRoutes);
  app.use('/reports', reportRoutes);
  app.use('/reviews', reviewRoutes);
  app.use('/payments', paymentRoutes);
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
