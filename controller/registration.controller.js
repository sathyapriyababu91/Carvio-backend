const RTO = require("../model/RTO.model");
const statesData = require("../data/statesData");

const SELECT_FIELDS =
  "stateName stateCode officeName city district registrationCodes";

const escapeRegex = (text) =>
  text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Old / common spellings people type -> the spelling used in the data
const PLACE_ALIAS = {
  orissa: "odisha",
  pondicherry: "puducherry",
  bangalore: "bengaluru",
  bangaluru: "bengaluru",
  mysore: "mysuru",
  trichy: "tiruchirapalli",
  madras: "chennai",
  bombay: "mumbai",
  calcutta: "kolkata",
  cochin: "kochi",
  trivandrum: "thiruvananthapuram",
  gurgaon: "gurugram",
  vizag: "visakhapatnam",
  vishakhapatnam: "visakhapatnam",
  tanjore: "thanjavur",
  tuticorin: "thoothukudi",
};

// "TN41" / "TN41W" -> 41 (used to put the codes in natural order)
const codeNumber = (doc) => {
  const first = (doc.registrationCodes || [])[0] || "";
  const match = String(first).match(/\d+/);
  return match ? parseInt(match[0], 10) : 0;
};

// City first, then office, then district, then state.
const placeRank = (doc, term) => {
  const t = term.toLowerCase();
  const city = String(doc.city || "").toLowerCase();

  if (city === t) return 0;
  if (city.startsWith(t)) return 1;
  if (city.includes(t)) return 2;
  if (String(doc.officeName || "").toLowerCase().includes(t)) return 3;
  if (String(doc.district || "").toLowerCase().includes(t)) return 4;
  return 5; // state name match
};

// "TN 41", "tn-41w", "TN04", "TN41AB1234" -> { stateCode, num, letters }
// பழைய plate prefixes -> இப்போதைய state code
const STATE_ALIAS = { TS: "TG", OR: "OD", UA: "UK" };

const parseCode = (raw) => {
  const clean = String(raw)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");

  const match = clean.match(/^([A-Z]{2})?(\d{1,3})([A-Z]{0,2})/);
  if (!match) return null;

  return {
    stateCode: match[1] ? STATE_ALIAS[match[1]] || match[1] : null,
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
    let cityTerm = "";

    if (state) {
      filter.stateCode = String(state).trim().toUpperCase();
    }

    if (city) {
      cityTerm = String(city).trim().toLowerCase();

      // The typed word and its modern spelling (Orissa -> Odisha).
      const terms = [cityTerm];
      if (PLACE_ALIAS[cityTerm]) terms.push(PLACE_ALIAS[cityTerm]);

      // Matches a city, an office, a district or a whole state name.
      filter.$or = terms.flatMap((term) => {
        const safe = escapeRegex(term);
        return [
          { city: { $regex: safe, $options: "i" } },
          { officeName: { $regex: safe, $options: "i" } },
          { district: { $regex: safe, $options: "i" } },
          { stateName: { $regex: safe, $options: "i" } },
        ];
      });

      // only offices that have registration codes
      filter["registrationCodes.0"] = { $exists: true };
    }

    let results = [];
    let stateFallback = null;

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

      // Office not in DB, but the state is known -> at least return the state
      if (!results.length && stateCode) {
        const known = statesData.find((s) => s.stateCode === stateCode);
        if (known) {
          stateFallback = {
            stateName: known.stateName,
            stateCode: known.stateCode,
            type: known.type,
          };
        }
      }
    } else {
      // A state name (Odisha, Tamil Nadu...) lists every RTO of that state.
      const found = await RTO.find(filter)
        .select(SELECT_FIELDS)
        .limit(300);

      const rankTerm = PLACE_ALIAS[cityTerm] || cityTerm;

      results = found
        .map((doc) => (typeof doc.toObject === "function" ? doc.toObject() : doc))
        .sort(
          (a, b) =>
            Math.min(placeRank(a, cityTerm), placeRank(a, rankTerm)) -
              Math.min(placeRank(b, cityTerm), placeRank(b, rankTerm)) ||
            String(a.stateName).localeCompare(String(b.stateName)) ||
            codeNumber(a) - codeNumber(b)
        )
        .slice(0, 200);
    }

    return res.status(200).json({
      success: true,
      count: results.length,
      results,
      ...(stateFallback && { stateFallback }),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

module.exports = { searchRegistration };