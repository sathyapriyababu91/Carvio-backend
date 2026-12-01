const RTO = require("../model/RTO.model");
const statesData = require("../data/statesData");

const escapeRegex = (text) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Get All States
const getStates = async (req, res) => {
  try {
    const states = [...statesData].sort((a, b) =>
      a.stateName.localeCompare(b.stateName)
    );

    res.status(200).json({
      success: true,
      count: states.length,
      states,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch states",
      error: error.message,
    });
  }
};

// Get RTO Offices By State
const getRTOsByState = async (req, res) => {
  try {
    const { state } = req.query;

    if (!state || !String(state).trim()) {
      return res.status(400).json({
        success: false,
        message: "State is required",
      });
    }

    const stateCode = String(state).trim().toUpperCase();

    const results = await RTO.find({ stateCode }).sort({
      officeName: 1,
    });

    res.status(200).json({
      success: true,
      count: results.length,
      results,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Failed to fetch RTO offices",
      error: error.message,
    });
  }
};

// All India Search By Registration Code or City
const searchRTO = async (req, res) => {
  try {
    const { state, code, city } = req.query;

    if (!code && !city) {
      return res.status(400).json({
        success: false,
        message: "Registration code or city is required",
      });
    }

    const baseQuery = {};

    if (state) {
      baseQuery.stateCode = String(state).trim().toUpperCase();
    }

    let results = [];

    if (code) {
      const cleaned = String(code)
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, "");

      // TN41, TN04, TN41W, TN41AB1234, or just 41
      const match = cleaned.match(/^([A-Z]{2})?(\d{1,3})([A-Z]{0,2})/);

      if (!match) {
        return res.status(400).json({
          success: false,
          message: "Enter a valid registration code, such as TN 41",
        });
      }

      const [, prefix, num, letters] = match;
      const stateCode = baseQuery.stateCode || prefix || null;
      const stripped = num.replace(/^0+/, "") || "0";

      if (stateCode) {
        baseQuery.stateCode = stateCode;
      }

      const statePart = stateCode ? escapeRegex(stateCode) : "[A-Z]{2}";

      // Most specific first: 41AB -> 41A -> 41
      for (let i = letters.length; i >= 0; i--) {
        const suffix = letters.slice(0, i);

        results = await RTO.find({
          ...baseQuery,
          registrationCodes: new RegExp(
            `^${statePart}0*${stripped}${suffix}$`
          ),
        })
          .sort({ stateName: 1, officeName: 1 })
          .limit(30);

        if (results.length) break;
      }
    } else {
      const searchText = String(city).trim();

      if (!searchText) {
        return res.status(400).json({
          success: false,
          message: "City name is required",
        });
      }

      const safeText = escapeRegex(searchText);

      results = await RTO.find({
        ...baseQuery,
        $or: [
          { city: { $regex: safeText, $options: "i" } },
          { officeName: { $regex: safeText, $options: "i" } },
          { district: { $regex: safeText, $options: "i" } },
        ],
      })
        .sort({ stateName: 1, officeName: 1 })
        .limit(30);
    }

    res.status(200).json({
      success: true,
      count: results.length,
      results,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "RTO search failed",
      error: error.message,
    });
  }
};

module.exports = {
  getStates,
  getRTOsByState,
  searchRTO,
};