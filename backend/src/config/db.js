const mongoose = require('mongoose');

const connectDB = async () => {
  const uri = process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/carpooling';

  try {
    await mongoose.connect(uri);
    console.log('MongoDB connesso');
  } catch (error) {
    console.error('Errore di connessione a MongoDB:', error.message);
    throw error;
  }
};

module.exports = connectDB;
