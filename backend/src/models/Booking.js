import mongoose from 'mongoose';

// 1. Lo stesso schema "Location" che hai messo in Ride.js
const locationSchema = new mongoose.Schema({
  name: { type: String, required: true },
  placeId: { type: String },
  geometry: {
    type: { 
      type: String, 
      enum: ['Point'], 
      default: 'Point' 
    },
    coordinates: { 
      type: [Number], // [Lng, Lat]
      default: [0, 0] 
    }
  }
}, { _id: false });

const bookingSchema = new mongoose.Schema(
  {
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
      index: true,
    },
    passengerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    
    // 2. Aggiorniamo from/to per usare il nuovo schema
    from: { type: locationSchema, required: true },
    to:   { type: locationSchema, required: true },

    time: {
      type: Date,
      required: true,
    },
    seats: {
      type: Number,
      required: true,
      min: 1,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'confirmed', 'cancelled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true }
);

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;