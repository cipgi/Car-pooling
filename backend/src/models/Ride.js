import mongoose from 'mongoose';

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
      type: [Number],
      default: [0, 0]
    }
  }
}, { _id: false });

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
    luggage: {
      type: Number,
      default: 0,
      min: 0,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
    },
  },
  { _id: false }
);

const pricingBreakdownSchema = new mongoose.Schema(
  {
    distanceKm: { type: Number, default: 0, min: 0 },
    motorwayDistanceKm: { type: Number, default: 0, min: 0 },
    fuelCost: { type: Number, default: 0, min: 0 },
    tollCost: { type: Number, default: 0, min: 0 },
    baseTripCost: { type: Number, default: 0, min: 0 },
    serviceFeeRate: { type: Number, default: 0, min: 0 },
    passengerCount: { type: Number, default: 1, min: 1 },
    basePerPerson: { type: Number, default: 0, min: 0 },
    serviceFeePerPassenger: { type: Number, default: 0, min: 0 },
    minimumServiceFeeAmount: { type: Number, default: 0, min: 0 },
    maximumServiceFeeAmount: { type: Number, default: 0, min: 0 },
    serviceFeeAmount: { type: Number, default: 0, min: 0 },
    grossTripCost: { type: Number, default: 0, min: 0 },
    splitPeopleCount: { type: Number, default: 1, min: 1 },
    pricePerPerson: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const rideSchema = new mongoose.Schema(
  {
    driverId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    driver: { type: String },
    from: { type: locationSchema, required: true },
    to:   { type: locationSchema, required: true },
    distanceValue: { type: Number, default: 0, min: 0 },
    durationValue: { type: Number, default: 0, min: 0 },

    time: { type: Date, required: true },
    seats: { type: Number, required: true, min: 1 },
    luggage: { type: Number, required: true, min: 0, default: 0 },
    price: { type: Number, required: true, min: 0 },
    pricing: { type: pricingBreakdownSchema, default: () => ({}) },
    shareLink: { type: String, trim: true },
    
    status: {
      type: String,
      enum: ['scheduled', 'in_progress', 'cancelled', 'completed'],
      default: 'scheduled',
      index: true,
    },
    startedAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    rewardsGranted: { type: Boolean, default: false },
    rewardPointsGranted: { type: Number, default: 0, min: 0 },
    passengers: {
      type: [passengerSchema],
      default: [],
    },
  },
  { timestamps: true }
);

rideSchema.index({ 'from.geometry': '2dsphere' });
rideSchema.index({ 'to.geometry': '2dsphere' });
rideSchema.index({ status: 1, time: 1, seats: 1, luggage: 1 });

rideSchema.methods.availableSeats = function availableSeats() {
  const takenSeats = this.passengers.reduce((sum, passenger) => sum + passenger.seats, 0);
  return this.seats - takenSeats;
};

rideSchema.methods.availableLuggage = function availableLuggage() {
  const takenLuggage = this.passengers.reduce((sum, passenger) => sum + (passenger.luggage || 0), 0);
  return this.luggage - takenLuggage;
};

const Ride = mongoose.model('Ride', rideSchema);
export default Ride;
