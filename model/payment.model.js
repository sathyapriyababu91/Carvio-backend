const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      immutable: true,
    },

    car: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Car",
      default: null,
      immutable: true,
    },

    amount: {
      type: Number,
      required: true,
      min: [1, "Payment amount must be at least ₹1"],
      validate: {
        validator: (value) =>
          Number.isFinite(value) && Number.isInteger(value),
        message: "Payment amount must be a valid whole number",
      },
      immutable: true,
    },

    purpose: {
      type: String,
      enum: [
        "VEHICLE_LISTING",
        "REACTIVATION",
        "BOOSTER_PACK",
      ],
      required: true,
      immutable: true,
    },

    boostType: {
      type: String,
      enum: ["15_DAYS", "30_DAYS"],
      default: null,
      immutable: true,
    },

    // Cashfree order_id (unique per payment attempt)
    orderId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      immutable: true,
    },

    // Session ID returned by Cashfree Create Order API for checkout
    paymentSessionId: {
      type: String,
      default: null,
      trim: true,
    },

    // Payment ID returned by Cashfree after payment attempt/completion
    cfPaymentId: {
      type: String,
      default: null,
      trim: true,
    },

    // How the user paid (e.g., upi, card, netbanking, wallet)
    paymentMethod: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 30,
      default: null,
    },

    status: {
      type: String,
      enum: ["CREATED", "PAID", "FAILED"],
      default: "CREATED",
      required: true,
    },
  },
  {
    timestamps: true,
    strict: "throw",
  }
);

// Useful for finding a user's recent payments
paymentSchema.index({
  user: 1,
  createdAt: -1,
});

// Useful for filtering payments by status
paymentSchema.index({
  status: 1,
  createdAt: -1,
});

module.exports = mongoose.model("Payment", paymentSchema);