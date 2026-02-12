import mongoose from 'mongoose';

const rewardSchema = new mongoose.Schema(
  {
    idPremio: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    nomePremio: {
      type: String,
      required: true,
      trim: true,
    },
    descrizione: {
      type: String,
      required: true,
      trim: true,
    },
    crediti: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    timestamps: true,
  }
);

rewardSchema.index({ idPremio: 1 }, { unique: true });

const Reward = mongoose.model('Reward', rewardSchema);

export default Reward;
