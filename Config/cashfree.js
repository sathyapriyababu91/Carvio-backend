// backend/Config/cashfree.js
const CASHFREE_API_VERSION = "2023-08-01";

const getCashfreeBaseUrl = () => {
  const env = (process.env.CASHFREE_ENV || "SANDBOX").toUpperCase();
  return env === "PRODUCTION" || env === "PROD"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
};

const getCashfreeHeaders = () => {
  const clientId = process.env.CASHFREE_CLIENT_ID;
  const clientSecret = process.env.CASHFREE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "Cashfree API keys are not configured in environment variables"
    );
  }

  return {
    "Content-Type": "application/json",
    "x-api-version": CASHFREE_API_VERSION,
    "x-client-id": clientId,
    "x-client-secret": clientSecret,
  };
};

module.exports = {
  CASHFREE_API_VERSION,
  getCashfreeBaseUrl,
  getCashfreeHeaders,
};