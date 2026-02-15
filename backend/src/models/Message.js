import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    ride: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Ride',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      index: true,
    },
    channel: {
      type: String,
      enum: ['group', 'private'],
      default: 'group',
      index: true,
    },
    sender: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    text: {
      type: String,
      required: true,
      trim: true,
      maxlength: 2000,
    },
    type: {
      type: String,
      enum: [
        'chat',
        'system',
        'special_request_notification',
        'special_request_driver_decision',
        'special_request_passenger_decision',
        'additional_request_submitted',
        'additional_request_surcharge_proposed',
        'additional_request_passenger_decision',
        'additional_request_payment',
      ],
      default: 'chat',
      index: true,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    timestamp: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  { timestamps: true }
);

messageSchema.index({ ride: 1, timestamp: 1 });
messageSchema.index({ booking: 1, type: 1, timestamp: 1 });
messageSchema.index({ ride: 1, channel: 1, booking: 1, timestamp: 1 });

const Message = mongoose.model('Message', messageSchema);

export default Message;
