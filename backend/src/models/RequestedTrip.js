import mongoose from 'mongoose';

const requestedTripSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    from: {
      name: { type: String, required: true, trim: true },
      placeId: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
    },
    to: {
      name: { type: String, required: true, trim: true },
      placeId: { type: String, trim: true, default: '' },
      city: { type: String, trim: true, default: '' },
    },
    date: {
      type: Date,
      required: true,
      index: true,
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
    status: {
      type: String,
      enum: ['active', 'matched', 'cancelled'],
      default: 'active',
      index: true,
    },
    notifiedRideIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Ride',
      },
    ],
    lastNotifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

requestedTripSchema.index(
  { userId: 1, 'from.city': 1, 'to.city': 1, date: 1, status: 1 },
  { name: 'requested_trip_city_lookup_idx' }
);

const RequestedTrip = mongoose.model('RequestedTrip', requestedTripSchema);

export default RequestedTrip;
