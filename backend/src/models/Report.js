import mongoose from 'mongoose';

const reportStatusHistorySchema = new mongoose.Schema(
  {
    status: {
      type: String,
      enum: ['inviata', 'letta', 'chiusa'],
      required: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
    changedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    note: {
      type: String,
      trim: true,
      maxlength: 500,
    },
  },
  { _id: false }
);

const reportSchema = new mongoose.Schema(
  {
    ticketId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    senderName: {
      type: String,
      required: true,
      trim: true,
    },
    senderEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 4000,
    },
    subject: {
      type: String,
      trim: true,
      maxlength: 200,
      default: '',
    },
    reportType: {
      type: String,
      enum: ['report bug', 'report profilo', 'report viaggio', 'report pagamento', 'altro'],
      default: 'altro',
      index: true,
    },
    status: {
      type: String,
      enum: ['inviata', 'letta', 'chiusa'],
      default: 'inviata',
      index: true,
    },
    statusHistory: {
      type: [reportStatusHistorySchema],
      default: [],
    },
    source: {
      type: String,
      enum: ['app', 'web', 'api'],
      default: 'app',
    },
  },
  {
    timestamps: true,
  }
);

reportSchema.index({ senderId: 1, createdAt: -1 });

const Report = mongoose.model('Report', reportSchema);

export default Report;
