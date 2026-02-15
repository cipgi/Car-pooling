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
        'announcement',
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
    readBy: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'User' }],
      default: [],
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
messageSchema.index({ sender: 1, timestamp: -1 });

messageSchema.pre('validate', function ensureSenderReadState(next) {
  if (!this.sender) {
    return next();
  }

  const senderId = this.sender.toString();
  const currentReadBy = Array.isArray(this.readBy) ? this.readBy : [];
  const alreadyRead = currentReadBy.some((entry) => String(entry) === senderId);
  if (!alreadyRead) {
    this.readBy = [...currentReadBy, this.sender];
  }

  return next();
});

const Message = mongoose.model('Message', messageSchema);

export default Message;
