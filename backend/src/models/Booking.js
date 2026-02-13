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

const specialRequestSchema = new mongoose.Schema(
  {
    text: { type: String, trim: true, maxlength: 500, default: '' },
    status: {
      type: String,
      enum: [
        'none',
        'pending_driver_review',
        'accepted',
        'rejected',
        'surcharge_proposed',
        'surcharge_accepted',
        'surcharge_rejected',
      ],
      default: 'none',
    },
    driverResponseReason: { type: String, trim: true, maxlength: 500, default: '' },
    surchargeAmount: { type: Number, default: 0, min: 0 },
    driverDecisionAt: { type: Date },
    passengerDecisionAt: { type: Date },
  },
  { _id: false }
);

const bookingPricingSchema = new mongoose.Schema(
  {
    seatUnitPrice: { type: Number, default: 0, min: 0 },
    baseAmount: { type: Number, default: 0, min: 0 },
    luggageSurchargeUnitPrice: { type: Number, default: 0, min: 0 },
    luggageSurchargeAmount: { type: Number, default: 0, min: 0 },
    luggageSurchargeDriverAmount: { type: Number, default: 0, min: 0 },
    luggageSurchargeServiceFeeAmount: { type: Number, default: 0, min: 0 },
    specialRequestSurchargeAmount: { type: Number, default: 0, min: 0 },
    totalAmount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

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
    luggage: {
      type: Number,
      default: 0,
      min: 0,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    pricing: {
      type: bookingPricingSchema,
      default: () => ({}),
    },
    specialRequest: {
      type: specialRequestSchema,
      default: () => ({}),
    },
    status: {
      type: String,
      enum: ['pending', 'pending_special_request', 'confirmed', 'cancelled'],
      default: 'pending',
      index: true,
    },
  },
  { timestamps: true }
);

const Booking = mongoose.model('Booking', bookingSchema);

export default Booking;
