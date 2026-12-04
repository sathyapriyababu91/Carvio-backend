
const Car = require("../model/car.model");
const User = require("../model/user.model");

// LISTING FEE

const getListingFee = (vehicleType, price) => {
  const numericPrice = Number(price);

  if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
    return null;
  }

  if (vehicleType === "Two Wheeler") {
    return 200;
  }

  if (
    vehicleType === "Car" ||
    vehicleType === "Commercial Vehicle"
  ) {
    if (numericPrice < 10000) return null;
    if (numericPrice <= 500000) return 250;
    if (numericPrice <= 1000000) return 300;
    return 500;
  }

  return null;
};

// FREE LISTING VALIDITY

const FREE_LISTING_DAYS = 30;

// FIRST FREE LISTING ONLY

const canUseFreeListing = async (user, vehicleType) => {
  if (user.freeListingUsedByCategory?.[vehicleType] === true) {
    return false;
  }

  const earlierFreeListing = await Car.exists({
    seller: user._id,
    vehicleType,
    isFreeListing: true
  });

  return !earlierFreeListing;
};

// LOCATION DETAILS HELPER

const buildLocationDetails = (details = {}) => ({
  street: details.street || "",
  area: details.area || "",
  city: details.city || "",
  district: details.district || "",
  state: details.state || "",
  pincode: details.pincode || "",
  country: details.country || "India",
  formattedAddress: details.formattedAddress || "",
  latitude:
    details.latitude !== undefined &&
    details.latitude !== null &&
    details.latitude !== ""
      ? Number(details.latitude)
      : null,
  longitude:
    details.longitude !== undefined &&
    details.longitude !== null &&
    details.longitude !== ""
      ? Number(details.longitude)
      : null
});

// 1. ADD NEW VEHICLE

const addCar = async (req, res) => {
  try {
    const seller = req.user.id;

    const {
      vehicleType,
      bodyType,
      title,
      brand,
      variant,
      modelName,
      year,
      color,
      seats,
      features,
      condition,
      kmsDriven,
      fuelType,
      transmission,
      ownerType,
      price,
      paymentMethod,
      location,
      locationDetails,
      description,
      images
    } = req.body;

    const validVehicleTypes = [
      "Car",
      "Two Wheeler",
      "Commercial Vehicle"
    ];

    if (!vehicleType || !validVehicleTypes.includes(vehicleType)) {
      return res.status(400).json({
        success: false,
        message: "Valid vehicle type is required"
      });
    }

    const numericPrice = Number(price);

    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid vehicle price"
      });
    }

    if (
      (vehicleType === "Car" ||
        vehicleType === "Commercial Vehicle") &&
      numericPrice < 10000
    ) {
      return res.status(400).json({
        success: false,
        message: "Car and Commercial Vehicle price must be at least ₹10,000"
      });
    }

    const user = await User.findById(seller);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    const finalModelName = modelName || variant;

    if (!finalModelName) {
      return res.status(400).json({
        success: false,
        message: "Vehicle model is required"
      });
    }

    const finalLocationDetails = buildLocationDetails(
      locationDetails || {}
    );

    const finalLocation =
      location ||
      finalLocationDetails.formattedAddress ||
      [
        finalLocationDetails.area,
        finalLocationDetails.city,
        finalLocationDetails.district,
        finalLocationDetails.state,
        finalLocationDetails.pincode
      ].filter(Boolean).join(", ");

    if (!finalLocation) {
      return res.status(400).json({
        success: false,
        message: "Vehicle location is required"
      });
    }

    const vehicleData = {
      vehicleType,
      bodyType: bodyType || undefined,
      title,
      brand,
      modelName: finalModelName,
      year,
      color: color || "",
      seats:
        seats !== undefined && seats !== null && seats !== ""
          ? Number(seats)
          : null,
      features: Array.isArray(features) ? features : [],
      condition,
      kmsDriven,
      fuelType,
      transmission,
      ownerType,
      price: numericPrice,
      paymentMethod,
      location: finalLocation,
      locationDetails: finalLocationDetails,
      description,
      images,
      seller: user._id
    };

    // CHECK FREE LISTING

    const freeListingAvailable =
      await canUseFreeListing(user, vehicleType);

    if (freeListingAvailable) {
      const expiryDate = new Date();

      expiryDate.setDate(
        expiryDate.getDate() + FREE_LISTING_DAYS
      );

      const freeCar = new Car({
        ...vehicleData,
        isFreeListing: true,
        listingFee: 0,
        paymentStatus: "FREE",
        status: "ACTIVE",
        expiresAt: expiryDate
      });

      const savedCar = await freeCar.save();

      const usedAt = new Date();

      user.set(
        `freeListingUsedByCategory.${vehicleType}`,
        true
      );

      user.set(
        `freeListingUsedAtByCategory.${vehicleType}`,
        usedAt
      );

      await user.save();

      return res.status(201).json({
        success: true,
        message: `Your ${vehicleType} listing is FREE for ${FREE_LISTING_DAYS} days.`,
        paymentRequired: false,
        amount: 0,
        car: savedCar
      });
    }

    // PAID LISTING

    const listingFee = getListingFee(
      vehicleType,
      numericPrice
    );

    if (listingFee === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle type or vehicle price"
      });
    }

    const pendingCar = new Car({
      ...vehicleData,
      isFreeListing: false,
      listingFee,
      paymentStatus: "PENDING",
      status: "PENDING_PAYMENT",
      expiresAt: null
    });

    const savedPendingCar = await pendingCar.save();

    return res.status(201).json({
      success: true,
      message: `₹${listingFee} payment is required to publish this ${vehicleType}.`,
      paymentRequired: true,
      amount: listingFee,
      carId: savedPendingCar._id,
      vehicleType,
      car: savedPendingCar
    });

  } catch (err) {
    console.error("ADD VEHICLE ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to add vehicle",
      error: err.message
    });
  }
};

// 2. GET ALL ACTIVE AND SOLD VEHICLES

const getAllCars = async (req, res) => {
  try {
    const now = new Date();

    await Car.updateMany(
      {
        status: "ACTIVE",
        expiresAt: {
          $ne: null,
          $lte: now
        }
      },
      {
        $set: {
          status: "DEACTIVATED"
        }
      }
    );

    await Car.updateMany(
      {
        boostStatus: "ACTIVE",
        boostEndDate: {
          $ne: null,
          $lte: now
        }
      },
      {
        $set: {
          boostStatus: "NONE",
          boostType: null,
          boostStartDate: null,
          boostEndDate: null
        }
      }
    );

    const cars = await Car.find({
      status: {
        $in: ["ACTIVE", "SOLD"]
      }
    }).populate("seller", "name phone");

    cars.sort((a, b) => {
      const aSold = a.status === "SOLD";
      const bSold = b.status === "SOLD";

      if (aSold && !bSold) return 1;
      if (!aSold && bSold) return -1;

      const aBoostActive =
        !aSold &&
        a.boostStatus === "ACTIVE" &&
        a.boostEndDate &&
        new Date(a.boostEndDate) > now;

      const bBoostActive =
        !bSold &&
        b.boostStatus === "ACTIVE" &&
        b.boostEndDate &&
        new Date(b.boostEndDate) > now;

      if (aBoostActive && !bBoostActive) return -1;
      if (!aBoostActive && bBoostActive) return 1;

      if (aBoostActive && bBoostActive) {
        return (
          new Date(b.boostEndDate) -
          new Date(a.boostEndDate)
        );
      }

      return (
        new Date(b.createdAt) -
        new Date(a.createdAt)
      );
    });

    return res.status(200).json({
      success: true,
      cars
    });

  } catch (err) {
    console.error("GET ALL VEHICLES ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to get vehicles",
      error: err.message
    });
  }
};

// 3. GET SINGLE VEHICLE

const getCarById = async (req, res) => {
  try {
    const car = await Car.findById(req.params.id)
      .populate("seller", "name phone");

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found"
      });
    }

    if (
      car.status === "ACTIVE" &&
      car.expiresAt &&
      car.expiresAt <= new Date()
    ) {
      car.status = "DEACTIVATED";
      await car.save();
    }

    if (
      car.boostStatus === "ACTIVE" &&
      car.boostEndDate &&
      car.boostEndDate <= new Date()
    ) {
      car.boostStatus = "NONE";
      car.boostType = null;
      car.boostStartDate = null;
      car.boostEndDate = null;
      await car.save();
    }

    return res.status(200).json({
      success: true,
      car
    });

  } catch (err) {
    console.error("GET VEHICLE ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to get vehicle",
      error: err.message
    });
  }
};

// 4. GET MY ADS

const getMyAds = async (req, res) => {
  try {
    const seller = req.user.id;

    const user = await User.findById(seller);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found"
      });
    }

    await Car.updateMany(
      {
        seller: user._id,
        status: "ACTIVE",
        expiresAt: {
          $ne: null,
          $lte: new Date()
        }
      },
      {
        $set: {
          status: "DEACTIVATED"
        }
      }
    );

    await Car.updateMany(
      {
        seller: user._id,
        boostStatus: "ACTIVE",
        boostEndDate: {
          $ne: null,
          $lte: new Date()
        }
      },
      {
        $set: {
          boostStatus: "NONE",
          boostType: null,
          boostStartDate: null,
          boostEndDate: null
        }
      }
    );

    const cars = await Car.find({
      seller: user._id,
      status: {
        $in: [
          "ACTIVE",
          "DEACTIVATED",
          "SOLD"
        ]
      }
    }).sort({
      createdAt: -1
    });

    return res.status(200).json({
      success: true,
      cars
    });

  } catch (err) {
    console.error("GET MY ADS ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to get your ads",
      error: err.message
    });
  }
};

// 5. REACTIVATE VEHICLE

const reactivateCar = async (req, res) => {
  try {
    const { id } = req.params;
    const seller = req.user.id;

    const car = await Car.findById(id);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found"
      });
    }

    if (car.seller.toString() !== seller.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to reactivate this vehicle"
      });
    }

    if (car.status === "SOLD") {
      return res.status(400).json({
        success: false,
        message: "This vehicle is already SOLD and cannot be reactivated."
      });
    }

    if (car.status === "ACTIVE") {
      return res.status(400).json({
        success: false,
        message: "This vehicle is already active"
      });
    }

    if (car.status === "PENDING_PAYMENT") {
      return res.status(400).json({
        success: false,
        message: "This vehicle already has a pending payment"
      });
    }

    const reactivationFee = getListingFee(
      car.vehicleType,
      Number(car.price)
    );

    if (!reactivationFee) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle type"
      });
    }

    return res.status(200).json({
      success: true,
      message: `${car.vehicleType} reactivation requires ₹${reactivationFee}.`,
      paymentRequired: true,
      amount: reactivationFee,
      carId: car._id,
      vehicleType: car.vehicleType
    });

  } catch (err) {
    console.error("REACTIVATE ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to process reactivation",
      error: err.message
    });
  }
};

// 6. UPDATE VEHICLE

const updateCar = async (req, res) => {
  try {
    const { id } = req.params;
    const seller = req.user.id;

    const {
      bodyType,
      brand,
      modelName,
      variant,
      year,
      color,
      seats,
      features,
      condition,
      kmsDriven,
      fuelType,
      transmission,
      ownerType,
      price,
      location,
      locationDetails,
      description,
      images
    } = req.body;

    const car = await Car.findById(id);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found"
      });
    }

    if (car.seller.toString() !== seller.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this vehicle"
      });
    }

    if (car.status === "SOLD") {
      return res.status(400).json({
        success: false,
        message: "This vehicle is already SOLD and cannot be edited."
      });
    }

    if (car.status === "PENDING_PAYMENT") {
      return res.status(400).json({
        success: false,
        message: "Please complete or cancel the pending payment before editing this listing"
      });
    }

    const finalModelName = modelName || variant;

    if (!finalModelName) {
      return res.status(400).json({
        success: false,
        message: "Vehicle model is required"
      });
    }

    const numericPrice = Number(price);

    if (
      price === undefined ||
      price === null ||
      price === "" ||
      !Number.isFinite(numericPrice) ||
      numericPrice <= 0
    ) {
      return res.status(400).json({
        success: false,
        message: "Enter a valid vehicle price"
      });
    }

    if (
      (car.vehicleType === "Car" ||
        car.vehicleType === "Commercial Vehicle") &&
      numericPrice < 10000
    ) {
      return res.status(400).json({
        success: false,
        message: "Car and Commercial Vehicle price must be at least ₹10,000"
      });
    }

    car.brand = brand;

    if (bodyType !== undefined) {
      car.bodyType = bodyType || null;
    }

    car.modelName = finalModelName;
    car.title = `${brand} ${finalModelName}`;
    car.year = year;
    car.condition = condition;
    car.kmsDriven = kmsDriven;
    car.fuelType = fuelType;
    car.transmission = transmission;
    car.ownerType = ownerType;
    car.price = numericPrice;

    // COLOR

    if (color !== undefined) {
      car.color = color || "";
    }

    // SEATS

    if (seats !== undefined) {
      car.seats =
        seats !== null && seats !== ""
          ? Number(seats)
          : null;
    }

    // FEATURES

    if (features !== undefined) {
      car.features = Array.isArray(features) ? features : [];
    }

    // LOCATION

    if (locationDetails !== undefined) {
      car.locationDetails = buildLocationDetails(locationDetails);
    }

    if (location !== undefined) {
      car.location = location;
    } else if (locationDetails !== undefined) {
      const details = buildLocationDetails(locationDetails);

      car.location =
        details.formattedAddress ||
        [
          details.area,
          details.city,
          details.district,
          details.state,
          details.pincode
        ].filter(Boolean).join(", ") ||
        car.location;
    }

    if (description !== undefined) {
      car.description = description;
    }

    if (images !== undefined) {
      car.images = images;
    }

    const updatedCar = await car.save();

    return res.status(200).json({
      success: true,
      message: "Vehicle updated successfully",
      car: updatedCar
    });

  } catch (err) {
    console.error("UPDATE VEHICLE ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to update vehicle",
      error: err.message
    });
  }
};

// 7. CHANGE LISTING STATUS

const updateCarStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const seller = req.user.id;
    const { status } = req.body;

    const allowedStatuses = [
      "ACTIVE",
      "DEACTIVATED",
      "SOLD"
    ];

    if (!allowedStatuses.includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status"
      });
    }

    const car = await Car.findById(id);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found"
      });
    }

    if (car.seller.toString() !== seller.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to change this vehicle"
      });
    }

    if (car.status === "SOLD") {
      return res.status(400).json({
        success: false,
        message: "This vehicle is already SOLD. Its status cannot be changed."
      });
    }

    if (car.status === "PENDING_PAYMENT") {
      return res.status(400).json({
        success: false,
        message: "Please complete the pending payment first"
      });
    }

    if (car.status === "DEACTIVATED") {
      return res.status(400).json({
        success: false,
        message: "A deactivated listing cannot be activated again. Please post it as a new listing."
      });
    }

    if (
      status === "ACTIVE" &&
      car.expiresAt &&
      car.expiresAt <= new Date()
    ) {
      return res.status(400).json({
        success: false,
        message: "This listing has expired. Please reactivate it with payment."
      });
    }

    car.status = status;

    const updatedCar = await car.save();

    return res.status(200).json({
      success: true,
      message: "Listing status updated",
      car: updatedCar
    });

  } catch (err) {
    console.error("UPDATE STATUS ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to update listing status",
      error: err.message
    });
  }
};

// 8. DELETE VEHICLE

const deleteCar = async (req, res) => {
  try {
    const { id } = req.params;
    const seller = req.user.id;

    const car = await Car.findById(id);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle not found"
      });
    }

    if (car.seller.toString() !== seller.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to delete this vehicle"
      });
    }

    await Car.findByIdAndDelete(id);

    return res.status(200).json({
      success: true,
      message: "Listing deleted successfully"
    });

  } catch (err) {
    console.error("DELETE VEHICLE ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to delete vehicle",
      error: err.message
    });
  }
};

// EXPORT

module.exports = {
  addCar,
  getAllCars,
  getCarById,
  getMyAds,
  reactivateCar,
  updateCar,
  updateCarStatus,
  deleteCar
};
