
const mongoose = require("mongoose");

const carSchema = new mongoose.Schema(
  {
    // VEHICLE CATEGORY
    vehicleType: {
      type: String,
      enum: ["Car", "Two Wheeler", "Commercial Vehicle"],
      required: true
    },

    // BASIC DETAILS
    title: {
      type: String,
      required: true,
      trim: true
    },

    brand: {
      type: String,
      required: true,
      trim: true
    },

    modelName: {
      type: String,
      required: true,
      trim: true
    },

variant: {
  type: String,
  trim: true,
  default: '',
},

    year: {
      type: Number,
      required: true
    },

    // BODY TYPE
    bodyType: {
      type: String,
      enum: ["Hatchback", "Sedan", "SUV", "MUV", "Luxury"],
      default: null
    },

    // COLOR
    color: {
      type: String,
      trim: true,
      default: ""
    },

    // SEATS
    seats: {
      type: Number,
      default: null
    },

    // FEATURES
    features: [
      {
        type: String,
        trim: true
      }
    ],

    // VEHICLE CONDITION
    condition: {
      type: String,
      enum: ["New", "Used", "Used Car", "Pre-Owned"],
      required: true
    },

    // SPECIFICATIONS
    kmsDriven: {
      type: Number,
      required: true
    },

    fuelType: {
      type: String,
      enum: ["Petrol", "Diesel", "CNG", "Electric"],
      required: true
    },

    transmission: {
      type: String,
      enum: ["Manual", "Automatic"],
      required: true
    },

    ownerType: {
      type: String,
      enum: [
        "1st Owner",
        "2nd Owner",
        "3rd Owner",
        "4th Owner",
        "4+ Owners"
      ],
      default: "1st Owner"
    },

    // PRICE
    price: {
      type: Number,
      required: true
    },

    // PAYMENT METHOD
    paymentMethod: {
      type: String,
      enum: [
        "GPay",
        "PhonePe",
        "Paytm",
        "Debit / Credit Card",
        "Bank Transfer",
        "Finance / Loan"
      ],
      required: true
    },

    // LOCATION - LEGACY DISPLAY FIELD
    location: {
      type: String,
      required: true,
      trim: true
    },

    // STRUCTURED LOCATION DETAILS
    locationDetails: {
      street: {
        type: String,
        trim: true,
        default: ""
      },
      area: {
        type: String,
        trim: true,
        default: ""
      },
      city: {
        type: String,
        trim: true,
        default: ""
      },
      district: {
        type: String,
        trim: true,
        default: ""
      },
      state: {
        type: String,
        trim: true,
        default: ""
      },
      pincode: {
        type: String,
        trim: true,
        default: ""
      },
      country: {
        type: String,
        trim: true,
        default: "India"
      },
      formattedAddress: {
        type: String,
        trim: true,
        default: ""
      },
      latitude: {
        type: Number,
        default: null
      },
      longitude: {
        type: Number,
        default: null
      }
    },

    // DESCRIPTION
    description: {
      type: String,
      trim: true,
      maxlength: 500,
      default: ""
    },

    // VEHICLE IMAGES
    images: [
      {
        type: String
      }
    ],

    // VEHICLE VIDEO
    video: {
      url: {
        type: String,
        default: null
      },
      publicId: {
        type: String,
        default: null
      },
      duration: {
        type: Number,
        max: 40,
        default: null
      }
    },

    // SELLER
    seller: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    },

    // LISTING PAYMENT
    isFreeListing: {
      type: Boolean,
      default: false
    },

    listingFee: {
      type: Number,
      default: 0
    },

    paymentStatus: {
      type: String,
      enum: ["FREE", "PENDING", "PAID", "FAILED"],
      default: "FREE"
    },

    // BOOSTER PACK
    boostStatus: {
      type: String,
      enum: ["NONE", "PENDING", "ACTIVE", "EXPIRED"],
      default: "NONE"
    },

    boostType: {
      type: String,
      enum: ["15_DAYS", "30_DAYS"],
      default: null
    },

    boostStartDate: {
      type: Date,
      default: null
    },

    boostEndDate: {
      type: Date,
      default: null
    },

    boostPaymentId: {
      type: String,
      default: null
    },

    // LISTING STATUS
    status: {
      type: String,
      enum: [
        "ACTIVE",
        "DEACTIVATED",
        "SOLD",
        "PENDING_PAYMENT"
      ],
      default: "ACTIVE"
    },

    // LISTING EXPIRY
    expiresAt: {
      type: Date,
      default: null
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("Car", carSchema);
