const Payment = require("../model/payment.model");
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

// BOOSTER PACK PRICES AND DURATIONS

const BOOSTER_PACKS = {
  "15_DAYS": {
    price: 250,
    days: 15,
  },
  "30_DAYS": {
    price: 500,
    days: 30,
  },
};

const PENDING_BOOST_WINDOW_MINUTES = 15;
const CASHFREE_API_VERSION = "2023-08-01";

const getCashfreeBaseUrl = () => {
  const env = (process.env.CASHFREE_ENV || "SANDBOX").toUpperCase();
  return env === "PRODUCTION" || env === "PROD"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
};

const getCashfreeHeaders = () => {
  const clientId = process.env.CASHFREE_CLIENT_ID;
  const clientSecret = process.env.CASHFREE_SECRET_KEY;

  if (!clientId || !clientSecret) {
    throw new Error("Cashfree API keys are not configured in environment variables");
  }

  return {
    "Content-Type": "application/json",
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": clientId,
    "x-client-secret": clientSecret,
  };
};

// Helper: Create order in Cashfree PG
const createCashfreeOrderApi = async ({
  orderId,
  orderAmount,
  user,
  orderNote,
}) => {
  const baseUrl = getCashfreeBaseUrl();
  const customerId = String(user?._id || "guest_user").replace(/[^a-zA-Z0-9_-]/g, "_");
  const rawPhone = String(user?.phone || user?.mobile || "9999999999").replace(/\D/g, "");
  const customerPhone = rawPhone.length >= 10 ? rawPhone.slice(-10) : "9999999999";
  const customerEmail = user?.email || "support@carvio.in";
  const customerName = user?.name || "Carvio Seller";

  const payload = {
    order_id: orderId,
    order_amount: Number(orderAmount),
    order_currency: "INR",
    order_note: orderNote,
    customer_details: {
      customer_id: customerId,
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone,
    },
  };

  const response = await fetch(`${baseUrl}/orders`, {
    method: "POST",
    headers: getCashfreeHeaders(),
    body: JSON.stringify(payload),
  });

  const data = await response.json();

  if (!response.ok || !data?.payment_session_id) {
    const errMsg = data?.message || "Failed to create Cashfree order";
    const error = new Error(errMsg);
    error.cashfreeResponse = data;
    error.cashfreeStatus = response.status;
    throw error;
  }

  return data;
};

// Helper: Fetch order & payments from Cashfree PG
const fetchCashfreeOrderAndPayments = async (orderId) => {
  const baseUrl = getCashfreeBaseUrl();
  const headers = getCashfreeHeaders();

  const [orderRes, paymentsRes] = await Promise.all([
    fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}`, {
      method: "GET",
      headers,
    }),
    fetch(`${baseUrl}/orders/${encodeURIComponent(orderId)}/payments`, {
      method: "GET",
      headers,
    }),
  ]);

  const orderData = await orderRes.json();
  const paymentsData = await paymentsRes.json();

  if (!orderRes.ok) {
    throw new Error(orderData?.message || "Failed to fetch Cashfree order");
  }

  return {
    orderData,
    paymentsList: Array.isArray(paymentsData) ? paymentsData : [],
  };
};

// 1. CREATE CASHFREE ORDER

const createPaymentOrder = async (req, res) => {
  try {
    const userId = req.user.id;
    const { purpose, carId, boostType } = req.body;
    const paymentPurpose = purpose || "VEHICLE_LISTING";

    if (
      ![
        "VEHICLE_LISTING",
        "REACTIVATION",
        "BOOSTER_PACK",
      ].includes(paymentPurpose)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid payment purpose",
      });
    }

    if (!carId) {
      return res.status(400).json({
        success: false,
        message: "Vehicle ID is required",
      });
    }

    const [car, user] = await Promise.all([
      Car.findById(carId),
      User.findById(userId).select("name email phone mobile"),
    ]);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle listing not found",
      });
    }

    if (car.seller.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to pay for this listing",
      });
    }

    // BOOSTER PACK PAYMENT

    if (paymentPurpose === "BOOSTER_PACK") {
      if (!boostType) {
        return res.status(400).json({
          success: false,
          message: "Booster pack is required",
        });
      }

      const pendingSince = new Date(
        Date.now() - PENDING_BOOST_WINDOW_MINUTES * 60 * 1000
      );

      const existingPendingPayment = await Payment.findOne({
        user: userId,
        car: car._id,
        purpose: "BOOSTER_PACK",
        status: "CREATED",
        createdAt: { $gte: pendingSince },
      });

      if (existingPendingPayment) {
        return res.status(409).json({
          success: false,
          message:
            "A booster payment is already pending for this vehicle. Please complete that payment first.",
        });
      }

      const selectedPack = BOOSTER_PACKS[boostType];

      if (!selectedPack) {
        return res.status(400).json({
          success: false,
          message: "Invalid booster pack",
        });
      }

      if (car.status !== "ACTIVE") {
        return res.status(400).json({
          success: false,
          message: "Only active listings can be boosted",
        });
      }

      if (
        car.boostStatus === "ACTIVE" &&
        car.boostEndDate &&
        new Date(car.boostEndDate) > new Date()
      ) {
        return res.status(400).json({
          success: false,
          message: "This vehicle already has an active boost",
        });
      }

      const orderId = `carvio_boost_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

      const cfOrder = await createCashfreeOrderApi({
        orderId,
        orderAmount: selectedPack.price,
        user,
        orderNote: `BOOSTER_PACK:${boostType}:${car._id}`,
      });

      const newPayment = new Payment({
        user: userId,
        car: car._id,
        amount: selectedPack.price,
        purpose: "BOOSTER_PACK",
        boostType,
        orderId: cfOrder.order_id,
        paymentSessionId: cfOrder.payment_session_id,
        status: "CREATED",
      });

      await newPayment.save();

      return res.status(200).json({
        success: true,
        message: "Booster payment order created successfully",
        environment: (process.env.CASHFREE_ENV || "SANDBOX").toUpperCase(),
        orderId: cfOrder.order_id,
        paymentSessionId: cfOrder.payment_session_id,
        amount: selectedPack.price,
        boostType,
        durationDays: selectedPack.days,
        order: cfOrder,
      });
    }

    // VEHICLE LISTING / REACTIVATION PAYMENT

    if (paymentPurpose === "VEHICLE_LISTING") {
      if (car.status !== "PENDING_PAYMENT") {
        return res.status(400).json({
          success: false,
          message: "This listing is not waiting for payment",
        });
      }
    }

    if (paymentPurpose === "REACTIVATION") {
      if (car.status !== "DEACTIVATED") {
        return res.status(400).json({
          success: false,
          message: "Only deactivated listings can be reactivated",
        });
      }
    }

    const listingFee = getListingFee(car.vehicleType, car.price);

    if (listingFee === null) {
      return res.status(400).json({
        success: false,
        message: "Invalid vehicle type or price",
      });
    }

    const prefix =
      paymentPurpose === "REACTIVATION"
        ? "carvio_reactivate"
        : "carvio_listing";
    const orderId = `${prefix}_${Date.now()}_${Math.floor(Math.random() * 1000)}`;

    const cfOrder = await createCashfreeOrderApi({
      orderId,
      orderAmount: listingFee,
      user,
      orderNote: `${paymentPurpose}:${car._id}`,
    });

    const newPayment = new Payment({
      user: userId,
      car: car._id,
      amount: listingFee,
      purpose: paymentPurpose,
      orderId: cfOrder.order_id,
      paymentSessionId: cfOrder.payment_session_id,
      status: "CREATED",
    });

    await newPayment.save();

    return res.status(200).json({
      success: true,
      message:
        paymentPurpose === "REACTIVATION"
          ? "Reactivation payment order created successfully"
          : "Payment order created successfully",
      environment: (process.env.CASHFREE_ENV || "SANDBOX").toUpperCase(),
      orderId: cfOrder.order_id,
      paymentSessionId: cfOrder.payment_session_id,
      amount: listingFee,
      vehicleType: car.vehicleType,
      order: cfOrder,
    });
  } catch (err) {
    // Full details go to the server logs (Render > Logs)
    console.error("CASHFREE ORDER ERROR:", err.message);
    console.error("CASHFREE ENV:", (process.env.CASHFREE_ENV || "SANDBOX").toUpperCase());
    console.error("CASHFREE KEYS SET:", {
      clientId: !!process.env.CASHFREE_CLIENT_ID,
      secret: !!process.env.CASHFREE_SECRET_KEY,
    });
    if (err.cashfreeResponse) {
      console.error(
        "CASHFREE RESPONSE:",
        err.cashfreeStatus,
        JSON.stringify(err.cashfreeResponse)
      );
    }
    console.error(err);

    return res.status(500).json({
      success: false,
      message: "Failed to create payment order",
      error: err.message,
      cashfree: err.cashfreeResponse || undefined,
    });
  }
};

// 2. VERIFY CASHFREE PAYMENT

const verifyPayment = async (req, res) => {
  try {
    const userId = req.user.id;
    const { orderId } = req.body;

    if (!orderId) {
      return res.status(400).json({
        success: false,
        message: "Order ID is required",
      });
    }

    const payment = await Payment.findOne({ orderId });

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment record not found",
      });
    }

    if (payment.user.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to verify this payment",
      });
    }

    // IDEMPOTENCY CHECK

    if (payment.status === "PAID") {
      return res.status(200).json({
        success: true,
        message: "Payment already verified",
        paymentId: payment.cfPaymentId,
        orderId: payment.orderId,
        carId: payment.car,
      });
    }

    if (payment.status !== "CREATED") {
      return res.status(400).json({
        success: false,
        message: "This payment cannot be verified",
      });
    }

    const { orderData, paymentsList } = await fetchCashfreeOrderAndPayments(orderId);

    const paidAttempt = paymentsList.find(
      (p) => String(p?.payment_status).toUpperCase() === "SUCCESS"
    );

    if (
      String(orderData?.order_status).toUpperCase() !== "PAID" ||
      !paidAttempt
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment is not completed yet",
      });
    }

    if (
      Number(orderData.order_amount) !== Number(payment.amount) ||
      orderData.order_currency !== "INR"
    ) {
      return res.status(400).json({
        success: false,
        message: "Cashfree order amount or currency mismatch",
      });
    }

    const cfPaymentId = String(paidAttempt.cf_payment_id || "");
    const rawMethod = paidAttempt.payment_group || paidAttempt.payment_method?.channel || null;
    const normalizedMethod = rawMethod ? String(rawMethod).toLowerCase() : null;

    if (payment.purpose === "BOOSTER_PACK") {
      const selectedPack = BOOSTER_PACKS[payment.boostType];

      if (!selectedPack || payment.amount !== selectedPack.price) {
        return res.status(400).json({
          success: false,
          message: "Booster pack amount does not match",
        });
      }
    }

    const car = await Car.findById(payment.car);

    if (!car) {
      return res.status(404).json({
        success: false,
        message: "Vehicle listing not found",
      });
    }

    if (car.seller.toString() !== userId.toString()) {
      return res.status(403).json({
        success: false,
        message: "You are not authorized to update this listing",
      });
    }

    // ACTIVATE BOOSTER AFTER VERIFIED PAYMENT

    if (payment.purpose === "BOOSTER_PACK") {
      if (car.status !== "ACTIVE") {
        return res.status(400).json({
          success: false,
          message: "Only active listings can be boosted",
        });
      }

      if (
        car.boostStatus === "ACTIVE" &&
        car.boostEndDate &&
        new Date(car.boostEndDate) > new Date()
      ) {
        return res.status(409).json({
          success: false,
          message: "This vehicle already has an active boost",
        });
      }

      const selectedPack = BOOSTER_PACKS[payment.boostType];
      const now = new Date();
      const boostEndDate = new Date(now);
      boostEndDate.setDate(boostEndDate.getDate() + selectedPack.days);

      car.boostStatus = "ACTIVE";
      car.boostType = payment.boostType;
      car.boostStartDate = now;
      car.boostEndDate = boostEndDate;
      car.boostPaymentId = cfPaymentId;

      await car.save();

      payment.cfPaymentId = cfPaymentId;
      payment.paymentMethod = normalizedMethod;
      payment.status = "PAID";

      await payment.save();

      return res.status(200).json({
        success: true,
        message: "Booster Pack activated successfully",
        paymentId: cfPaymentId,
        orderId,
        carId: car._id,
        boostType: payment.boostType,
        boostEndDate,
      });
    }

    // VERIFY LISTING / REACTIVATION FEE

    const currentFee = getListingFee(car.vehicleType, car.price);

    if (currentFee === null || currentFee !== payment.amount) {
      return res.status(400).json({
        success: false,
        message:
          "Listing fee has changed. Please create a new payment order",
      });
    }

    if (payment.purpose === "VEHICLE_LISTING") {
      if (car.status !== "PENDING_PAYMENT") {
        return res.status(400).json({
          success: false,
          message: "Vehicle listing is not pending payment",
        });
      }
    } else if (payment.purpose === "REACTIVATION") {
      if (car.status !== "DEACTIVATED") {
        return res.status(400).json({
          success: false,
          message: "Vehicle listing is not deactivated",
        });
      }
    } else {
      return res.status(400).json({
        success: false,
        message: "Invalid payment purpose",
      });
    }

    // ACTIVATE LISTING

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + 30);

    car.paymentStatus = "PAID";
    car.status = "ACTIVE";
    car.listingFee = payment.amount;
    car.expiresAt = expiryDate;

    if (payment.purpose === "VEHICLE_LISTING") {
      car.isFreeListing = false;
    }

    await car.save();

    payment.cfPaymentId = cfPaymentId;
    payment.paymentMethod = normalizedMethod;
    payment.status = "PAID";

    await payment.save();

    return res.status(200).json({
      success: true,
      message:
        payment.purpose === "REACTIVATION"
          ? "Vehicle reactivated successfully"
          : "Payment verified and vehicle listing activated successfully",
      paymentId: cfPaymentId,
      orderId,
      carId: car._id,
    });
  } catch (err) {
    console.error("PAYMENT VERIFICATION ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Payment verification failed",
    });
  }
};

// 3. LOGGED-IN USER PAYMENT HISTORY

const getMyPayments = async (req, res) => {
  try {
    const userId =
      req.user.id ||
      req.user._id ||
      req.user.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Invalid token",
      });
    }

    const payments = await Payment.find({
      user: userId,
      status: { $in: ["PAID", "FAILED"] },
    })
      .populate("car", "title brand modelName vehicleType")
      .sort({ createdAt: -1 })
      .lean();

    const result = payments.map((payment) => ({
      ...payment,
      paidAt:
        payment.status === "PAID"
          ? payment.updatedAt
          : null,
    }));

    return res.status(200).json({
      success: true,
      payments: result,
    });
  } catch (err) {
    console.error("MY PAYMENTS ERROR:", err);

    return res.status(500).json({
      success: false,
      message: "Unable to load payments",
    });
  }
};

module.exports = {
  createPaymentOrder,
  verifyPayment,
  getMyPayments,
};