const fs = require("fs");
const path = require("path");

const tnData = require("./rtoData.tn");
const statesData = require("./statesData");

// Raw lists copied from the Vahan dashboard: one .txt file per state in data/raw/
// Line format:  NAME - CODE( DD-MON-YYYY )
const RAW_DIR = path.join(__dirname, "raw");

const stateNameByCode = new Map(
  statesData.map((state) => [state.stateCode, state.stateName])
);

const LINE_REGEX =
  /^[\s*\-•]*(.+?)\s+-\s+([A-Z]{2}\d+)\s*\(\s*([^)]*?)\s*\)\s*$/;
const HEADER_REGEX = /Running Office\s*\(\s*(\d+)\s*\/\s*(\d+)\s*\)/i;

const detectOfficeType = (officeName) => {
  const name = officeName.toUpperCase();

  if (/\bSTA\b|STATE TRANSPORT AUTHORITY/.test(name)) return "STA";
  if (/\bUO\b|UNIT OFFICE/.test(name)) return "UO";
  if (/\bSRTO\b/.test(name)) return "SRTO";
  if (/\bARTO\b/.test(name)) return "ARTO";
  if (/\bDTO\b/.test(name)) return "DTO";
  if (/\bRTO\b/.test(name)) return "RTO";

  return "OTHER";
};

const getCityName = (officeName, officeType) => {
  if (officeType === "STA") {
    return null;
  }

  const city = officeName
    .replace(/\s*\([^)]*\)/g, "")
    .replace(/\b(SRTO|RTO|UO|UNIT OFFICE)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();

  return city || null;
};

const records = [...tnData];

const usedOfficeKeys = new Set(
  records.map((item) => `${item.stateCode}|${item.vahanOfficeCode}`)
);
const usedRtoKeys = new Set(
  records
    .filter((item) => item.rtoCode)
    .map((item) => `${item.stateCode}|${item.rtoCode}`)
);

if (fs.existsSync(RAW_DIR)) {
  const files = fs
    .readdirSync(RAW_DIR)
    .filter((file) => file.toLowerCase().endsWith(".txt"))
    .sort();

  files.forEach((file) => {
    const lines = fs
      .readFileSync(path.join(RAW_DIR, file), "utf8")
      .split(/\r?\n/);

    let expected = null;
    let parsed = 0;
    const otherOffices = [];
    let duplicates = 0;

    lines.forEach((rawLine) => {
      const line = rawLine.trim();

      if (!line) return;

      const header = line.match(HEADER_REGEX);
      if (header) {
        expected = Number(header[1]);
        return;
      }

      const match = line.match(LINE_REGEX);

      if (!match) {
        console.warn(`[rtoData] ${file}: could not read line -> ${line}`);
        return;
      }

      const officeName = match[1].trim();
      const vahanOfficeCode = match[2].trim().toUpperCase();
      const stateCode = vahanOfficeCode.match(/^[A-Z]+/)[0];

      if (!stateNameByCode.has(stateCode)) {
        console.warn(
          `[rtoData] ${file}: state code ${stateCode} is not in statesData (${line})`
        );
      }

      const officeKey = `${stateCode}|${vahanOfficeCode}`;
      if (usedOfficeKeys.has(officeKey)) {
        duplicates += 1;
        return;
      }
      usedOfficeKeys.add(officeKey);

      const officeType = detectOfficeType(officeName);

      let rtoCode = null;
      const digits = vahanOfficeCode.slice(stateCode.length);

      const hasPlateCode = ["RTO", "SRTO", "ARTO", "DTO"].includes(officeType);

      if (hasPlateCode && /^\d+$/.test(digits)) {
        const number = digits.replace(/^0+/, "") || "0";
        rtoCode = number.padStart(2, "0");

        const rtoKey = `${stateCode}|${rtoCode}`;
        if (usedRtoKeys.has(rtoKey)) {
          console.warn(
            `[rtoData] ${file}: rtoCode ${rtoCode} already used, set to null for ${vahanOfficeCode}`
          );
          rtoCode = null;
        } else {
          usedRtoKeys.add(rtoKey);
        }
      }

      records.push({
        stateName: stateNameByCode.get(stateCode) || stateCode,
        stateCode,
        rtoCode,
        vahanOfficeCode,
        officeName,
        officeType,
        city: getCityName(officeName, officeType),
      });

      if (officeType === "OTHER") {
        otherOffices.push(`${officeName} (${vahanOfficeCode})`);
      }

      parsed += 1;
    });

    if (otherOffices.length) {
      console.warn(
        `[rtoData] ${file}: ${otherOffices.length} offices have no known type (OTHER, no plate code): ${otherOffices.join(", ")}`
      );
    }

    if (expected !== null && expected !== parsed + duplicates) {
      console.warn(
        `[rtoData] ${file}: dashboard says ${expected} offices but ${parsed + duplicates} were read`
      );
    } else {
      console.log(
        `[rtoData] ${file}: ${parsed} offices read` +
          (duplicates ? ` (${duplicates} already loaded, skipped)` : "")
      );
    }
  });
}

module.exports = records;