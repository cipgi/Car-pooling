const express = require('express');
const cors = require('cors');
const { errors } = require('celebrate');
const swaggerUi = require('swagger-ui-express');
const openapiSpec = require('./docs/openapi');
const authRoutes = require('./routes/auth');
const tripRoutes = require('./routes/trips');
const requestRoutes = require('./routes/requests');
const messageRoutes = require('./routes/messages');
const rewardRoutes = require('./routes/rewards');
const errorHandler = require('./middleware/errorHandler');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.use('/api/docs', swaggerUi.serve, swaggerUi.setup(openapiSpec));
app.use('/api/auth', authRoutes);
app.use('/api/trips', tripRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/rewards', rewardRoutes);

app.use(errors());
app.use(errorHandler);

module.exports = app;
