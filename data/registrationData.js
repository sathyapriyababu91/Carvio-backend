const RTO = require("../model/RTO.model");

const SELECT_FIELDS =
  "stateName stateCode officeName city district registrationCodes";

const escapeRegex = (text) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "TN 41", "tn-41w", "TN04", "TN41AB1234" -> { stateCode, num, letters }
const parseCode = (raw) => {
  const clean = String(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  const match = clean.match(/^([A-Z]{2})?(\d{1,3})([A-Z]{0,2})/);
  if (!match) return null;

  return {
    stateCode: match[1] || null,
    num: match[2],
    letters: match[3],
  };
};

// Matches stored codes like TN41, TN04, TN4, TN41W
const buildCodeRegex = (stateCode, num, suffix) => {
  const stripped = num.replace(/^0+/, "") || "0";
  const statePart = stateCode ? escapeRegex(stateCode) : "[A-Z]{2}";
  return new RegExp(`^${statePart}0*${stripped}${suffix}$`);
};

const searchRegistration = async (req, res) => {
  try {
    const { code, city, state } = req.query;

    if (!code && !city) {
      return res.status(400).json({
        success: false,
        message: "Please provide registration code or city",
      });
    }

    const filter = {};

    if (state) {
      filter.stateCode = String(state).trim().toUpperCase();
    }

    if (city) {
      const safeCity = escapeRegex(String(city).trim());

      filter.$or = [
        { city: { $regex: safeCity, $options: "i" } },
        { officeName: { $regex: safeCity, $options: "i" } },
      ];

      // only offices that have registration codes
      filter["registrationCodes.0"] = { $exists: true };
    }

    let results = [];

    if (code) {
      const parsed = parseCode(code);

      if (!parsed) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid registration code, such as TN 41",
        });
      }

      const stateCode = filter.stateCode || parsed.stateCode;

      if (stateCode && !filter.stateCode) {
        filter.stateCode = stateCode;
      }

      // Most specific first: 41AB -> 41A -> 41
      for (let i = parsed.letters.length; i >= 0; i--) {
        const suffix = parsed.letters.slice(0, i);

        results = await RTO.find({
          ...filter,
          registrationCodes: buildCodeRegex(stateCode, parsed.num, suffix),
        })
          .select(SELECT_FIELDS)
          .limit(30);

        if (results.length) break;
      }
    } else {
      results = await RTO.find(filter)
        .select(SELECT_FIELDS)
        .sort({ stateName: 1, city: 1 })
        .limit(30);
    }

    return res.status(200).json({
      success: true,
      count: results.length,
      results,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = { searchRegistration };