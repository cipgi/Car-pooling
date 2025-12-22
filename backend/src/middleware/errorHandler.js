/* eslint-disable no-console */
const errorHandler = (err, req, res, next) => {
  console.error(err);

  const statusCode = err.statusCode || err.status || 500;
  const payload = {
    message: err.message || 'Errore interno del server',
  };

  if (err.details) {
    payload.details = err.details;
  }

  res.status(statusCode).json(payload);
};

module.exports = errorHandler;
