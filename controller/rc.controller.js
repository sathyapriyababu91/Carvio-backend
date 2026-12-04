// backend/controller/rc.controller.js   (Cashfree Secure ID - Vehicle RC)
// Requires Node 18+ (global fetch).
// .env:
//   CASHFREE_VRS_CLIENT_ID=...        (Secure ID key, NOT the payment key)
//   CASHFREE_VRS_CLIENT_SECRET=...
//   CASHFREE_VRS_BASE_URL=https://sandbox.cashfree.com/verification   (test)
//   # production: https://api.cashfree.com/verification  (with PRODUCTION keys)
//   RC_MASK_OWNER=true                (masking is ON unless set to false)

// normal series (TN38BH6296) or Bharat series (22BH1234AA)
const REG_PATTERN = /^([A-Z]{2}[0-9]{1,2}[A-Z]{0,3}[0-9]{1,4}|[0-9]{2}BH[0-9]{4}[A-Z]{1,2})$/;

const cleanReg = (v) => String(v || "").replace(/[^A-Za-z0-9]/g, "").toUpperCase();

const maskName = (name) =>
  String(name || "")
    .split(" ")
    .map((w) => (w.length <= 2 ? w : `${w[0]}${"*".repeat(w.length - 2)}${w[w.length - 1]}`))
    .join(" ");

// show only the last 4 characters (chassis / engine number)
const maskId = (v) => (v ? `${"*".repeat(Math.max(v.length - 4, 0))}${v.slice(-4)}` : undefined);

const orUndef = (v) => (v === null || v === undefined || v === "" ? undefined : String(v));

// Cashfree response -> shape used by RcCheckModal.js
const mapVehicle = (d = {}) => ({
  ownerName: orUndef(d.owner),
  fatherName: orUndef(d.owner_father_name),
  ownerSerial: d.owner_count ? `${d.owner_count} Owner` : undefined,
  model: [d.vehicle_manufacturer_name, d.model].filter(Boolean).join(" ") || undefined,
  maker: orUndef(d.vehicle_manufacturer_name),
  vehicleClass: orUndef(d.class),
  fuelType: orUndef(d.type),
  color: orUndef(d.vehicle_colour || d.vehicle_color),
  seatCapacity: orUndef(d.vehicle_seat_capacity),
  normsType: orUndef(d.norms_type),
  chassisNo: orUndef(d.chassis),
  engineNo: orUndef(d.engine),
  registrationDate: orUndef(d.reg_date),
  rtoOffice: orUndef(d.reg_authority),
  financer: orUndef(d.rc_financer),
  rcStatus: orUndef(d.rc_status),
  rcExpiryDate: orUndef(d.rc_expiry_date),
  insuranceCompany: orUndef(d.vehicle_insurance_company_name),
  insuranceValidUpto: orUndef(d.vehicle_insurance_upto),
  pucValidUpto: orUndef(d.pucc_upto),
  roadTaxValidUpto: orUndef(d.vehicle_tax_upto),
});

// POST /rc/verify
exports.verifyRc = async (req, res) => {
  try {
    const reg = cleanReg(req.body?.regNumber);
    if (!REG_PATTERN.test(reg)) {
      return res.status(400).json({ success: false, message: "Invalid registration number" });
    }

    const {
      CASHFREE_VRS_CLIENT_ID,
      CASHFREE_VRS_CLIENT_SECRET,
      CASHFREE_VRS_BASE_URL,
      RC_MASK_OWNER,
    } = process.env;

    if (!CASHFREE_VRS_CLIENT_ID || !CASHFREE_VRS_CLIENT_SECRET) {
      return res.status(503).json({ success: false, message: "RC service not configured" });
    }

    const baseUrl = CASHFREE_VRS_BASE_URL || "https://sandbox.cashfree.com/verification";

    const response = await fetch(`${baseUrl}/vehicle-rc`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": CASHFREE_VRS_CLIENT_ID,
        "x-client-secret": CASHFREE_VRS_CLIENT_SECRET,
      },
      body: JSON.stringify({
        verification_id: `VRC${Date.now()}_${Math.floor(Math.random() * 10000)}`, // unique per request
        vehicle_number: reg,
      }),
    });
const responseText = await response.text();

let json = {};

try {
  json = JSON.parse(responseText);
} catch {
  json = { rawResponse: responseText };
}

console.log("========== CASHFREE RC DEBUG ==========");
console.log("HTTP STATUS:", response.status);
console.log("RESPONSE BODY:", json);
console.log("========================================");
    // provider-side problems (wrong keys, IP not whitelisted, low balance...) -> don't leak details
    return res.status(502).json({
      success: false,
      message: "RC service is unavailable right now. Please try again later.",
    });
  } catch (err) {
    console.log("RC VERIFY ERROR:", err);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};