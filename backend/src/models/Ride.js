import mongoose from 'mongoose';

// 1. Nuovo Schema per la Posizione (GeoJSON)
const locationSchema = new mongoose.Schema({
  name: { type: String, required: true }, // Es: "Trento - Piazza Duomo"
  placeId: { type: String },              // ID univoco di Google Maps
  geometry: {
    type: { 
      type: String, 
      enum: ['Point'], 
      default: 'Point' 
    },
    coordinates: { 
      type: [Number], // Importante: [Longitudine, Latitudine]
      default: [0, 0] 
    }
  }
}, { _id: false });

// 2. Schema Passeggeri (INVARIATO)
const passengerSchema = new mongoose.Schema(
  {
    passenger: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    seats: {
      type: Number,
      required: true,
      min: 1,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
    },
  },
  { _id: false }
);

// 3. Schema Corsa (AGGIORNATO)
const rideSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    driver: { type: String }, // Cache del nome autista
    
    // --- MODIFICA PRINCIPALE ---
    from: { type: locationSchema, required: true },
    to:   { type: locationSchema, required: true },
    
    // Campi per l'algoritmo di prezzo
    distanceValue: { type: Number }, // Distanza in metri
    durationValue: { type: Number }, // Durata in secondi
    // ---------------------------

    time: { type: Date, required: true },
    seats: { type: Number, required: true, min: 1 },
    price: { type: Number, required: true, min: 0 },
    
    status: {
      type: String,
      enum: ['scheduled', 'cancelled', 'completed'],
      default: 'scheduled',
      index: true,
    },
    passengers: {
      type: [passengerSchema],
      default: [],
    },
  },
  { timestamps: true }
);

// Indici per la ricerca veloce su mappa
rideSchema.index({ 'from.geometry': '2dsphere' });
rideSchema.index({ 'to.geometry': '2dsphere' });

rideSchema.methods.availableSeats = function availableSeats() {
  const takenSeats = this.passengers.reduce((sum, passenger) => sum + passenger.seats, 0);
  return this.seats - takenSeats;
};

const Ride = mongoose.model('Ride', rideSchema);
export default Ride;