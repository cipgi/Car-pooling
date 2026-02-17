import mongoose from 'mongoose';

const rewardTransactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      uppercase: true,
      index: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    userEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
    },
    userName: {
      type: String,
      required: true,
      trim: true,
    },
    reward: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Reward',
      required: true,
      index: true,
    },
    rewardIdPremio: {
      type: String,
      required: true,
      trim: true,
    },
    rewardName: {
      type: String,
      required: true,
      trim: true,
    },
    rewardNameEn: {
      type: String,
      trim: true,
      default: '',
    },
    pointsSpent: {
      type: Number,
      required: true,
      min: 0,
    },
    balanceAfter: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

rewardTransactionSchema.index({ user: 1, createdAt: -1 });

const RewardTransaction = mongoose.model('RewardTransaction', rewardTransactionSchema);

export default RewardTransaction;
