const mongoose = require("mongoose");

const rtoSchema = new mongoose.Schema(
  {
    stateName: {
      type: String,
      required: true,
      trim: true,
    },

    stateCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },

    officeName: {
      type: String,
      required: true,
      trim: true,
    },

    city: {
      type: String,
      required: true,
      trim: true,
    },

    district: {
      type: String,
      trim: true,
      default: null,
    },

    // Plate codes without state prefix, e.g. ["41"], ["41W"]
    registrationCodes: {
      type: [{ type: String, uppercase: true, trim: true }],
      required: true,
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

rtoSchema.index(
  { stateCode: 1, registrationCodes: 1 },
  { unique: true }
);

rtoSchema.index({ city: 1 });

module.exports = mongoose.model("RTO", rtoSchema);