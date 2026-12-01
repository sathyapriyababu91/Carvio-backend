const fs = require("fs");
const path = require("path");

try {
  require("dotenv").config();
} catch (_) {
  
}


try {
  require("dns").setServers(["8.8.8.8", "1.1.1.1"]);
} catch (_) {

}

const statesData = require("../data/statesData");

const WIKI_FILE = path.join(__dirname, "../data/raw/wiki.txt");
const VAHAN_FILE = path.join(__dirname, "../data/raw/ALL.txt");

const INCLUDE_3DIGIT = process.argv.includes("--include-3digit");
const stateByCode = new Map(statesData.map((s) => [s.stateCode, s]));

// helpers
const collapse = (s) => s.replace(/\s+/g, " ").trim();

const titleCase = (s) => s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());

const LINK_RE = /\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g;

// wikitext -> plain text
const clean = (raw) => {
  let t = String(raw || "");
  t = t.replace(/<!--[\s\S]*?-->/g, " ");
  t = t.replace(/<ref[^>]*\/>/g, " ").replace(/<ref[^>]*>[\s\S]*?<\/ref>/g, " ");
  for (let i = 0; i < 3; i++) t = t.replace(/\{\{[^{}]*\}\}/g, " ");
  t = t.replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, " ");
  t = t.replace(LINK_RE, (_, a, b) => b || a);
  t = t.replace(/<br\s*\/?>/gi, " ").replace(/<[^>]+>/g, " ");
  t = t.replace(/'{2,}/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
  return collapse(t);
};

const districtLinks = (raw) => {
  const out = [];
  String(raw || "").replace(LINK_RE, (_, a, b) => {
    const label = collapse(b || a);
    if (/district/i.test(label)) out.push(label);
    return "";
  });
  return out;
};

const stripDistrictWord = (s) => collapse(s.replace(/\s+district\s*$/i, ""));

// "Chennai (Central): Ayanavaram" -> "Chennai", "Ananthapuramu District" -> "Ananthapuramu"
const cityFromOffice = (office) => {
  const base = collapse(office.replace(/\([^)]*\)/g, " "));
  const first = base.split(/\s*[:,;\/]\s*|\s+-\s+/)[0];
  return titleCase(stripDistrictWord(first.replace(/\bRTO\b|\bARTO\b|\bUO\b/gi, "")));
};

const normCode = (state, num, letters) => `${state}${parseInt(num, 10)}${letters || ""}`;

// ---------------------------------------------------------------- wikitext parser
const CELL_ATTR_RE =
  /^\s*(?:(?:style|scope|rowspan|colspan|class|width|align|bgcolor|valign)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s|]+)\s*)+\|(?!\|)([\s\S]*)$/;

const splitCells = (line) => {
  const body = line.slice(1); // leading | or !
  return body.split(/\|\||!!/).map((part) => {
    const m = part.match(CELL_ATTR_RE);
    if (m) return m[1].trim();
    // header like: style="width:30%; | Office location
    if (!part.includes("[[") && part.includes("|")) return part.slice(part.lastIndexOf("|") + 1).trim();
    return part.trim();
  });
};

const CODE_IN_CELL = /\b([A-Z]{2})[-\s]?(\d{1,3})([A-Z]{0,2})(?![A-Za-z0-9])/g;

const extractCodes = (cell0, section) => {
  const text = clean(cell0);
  if (/\bto\b/i.test(text)) return []; // "UP-1 to UP-10" மாதிரி ranges
  const codes = [];
  let m;
  CODE_IN_CELL.lastIndex = 0;
  while ((m = CODE_IN_CELL.exec(text))) {
    if (m[1] !== section) continue;
    if (!INCLUDE_3DIGIT && m[2].length === 3) continue;
    codes.push(normCode(m[1], m[2], m[3]));
  }
  return codes;
};

const pickDistrict = (cells, headers) => {
  let annotIdx = headers ? headers.findIndex((h) => /annotation/i.test(h)) : -1;
  if (annotIdx < 2) annotIdx = cells.length >= 4 ? cells.length - 1 : cells.length;
  const order = [];
  for (let i = 2; i < annotIdx; i++) order.push(i);
  order.push(1);
  for (const i of order) {
    const links = districtLinks(cells[i]);
    if (links.length) return stripDistrictWord(links[0]);
    if (headers && /^district$/i.test(headers[i] || "")) {
      const t = clean(cells[i]);
      if (t && t.length <= 35) return t;
    }
  }
  return null;
};

const SKIP_OFFICE = /defunct|police|statewide|entire|not allocated|reserved|governor|\bvehicles\b/i;

/**
 * wiki.txt -> { docs, skipped }
 */
const parseWiki = (text) => {
  const docs = new Map(); // code -> doc
  const skipped = [];
  let section = null;
  let table = null; // { headers, rows }

  const flushTable = () => {
    if (!table || !section || !stateByCode.has(section)) {
      table = null;
      return;
    }
    for (const cells of table.rows) {
      if (!cells.length) continue;
      if (/^code$/i.test(clean(cells[0]))) {
        table.headers = cells.map(clean);
        continue;
      }
      const codes = extractCodes(cells[0], section);
      if (!codes.length) continue;

      let office = clean(cells[1]).replace(/^Location:\s*/i, "");
      const state = stateByCode.get(section);
      let city;
      let district = pickDistrict(cells, table.headers);

      if (section === "AP" && codes.every((c) => c === "AP39" || c === "AP40")) {
        // one-state-one-code: AP39/AP40  Andhra Pradesh
        office = "Andhra Pradesh (all districts, RTA)";
        city = "Andhra Pradesh";
        district = null;
      } else {
        office = collapse(office.replace(/\s*,?\s*\balso\b.*$/i, ""));
        // (KA-01: "Bengaluru Central, HSR Layout (Previously ...)")
        if (office.length > 60) {
          office = collapse(office.replace(/\([^)]*\)/g, " "));
          if (office.length > 60) office = collapse(office.split(/,|\balso\b/i)[0]);
        }
        if (!office || office.length > 60 || SKIP_OFFICE.test(office.replace(/\([^)]*\)/g, " "))) { // () உள்ள விளக்கம் (commercial vehicles) skip காரணம் இல்ல
          skipped.push({ code: codes.join(","), reason: "office-empty-or-special", text: office.slice(0, 50) });
          continue;
        }
        city = section === "DL" ? "Delhi" : cityFromOffice(office); // DL: depot/sector பேர் city இல்ல
        if (city.length > 30) city = collapse(city.split(/\s+District\b/i)[0]);
        if (!city) {
          skipped.push({ code: codes.join(","), reason: "no-city", text: office });
          continue;
        }
      }

      for (const code of codes) {
        if (docs.has(code)) continue; // முதல் entry தான்
        docs.set(code, {
          stateName: state.stateName,
          stateCode: state.stateCode,
          officeName: office,
          city,
          district,
          registrationCodes: [code],
          source: "wiki",
        });
      }
    }
    table = null;
  };

  let row = null;
  const pushRow = () => {
    if (table && row && row.length) table.rows.push(row);
    row = null;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, "");

    const h = line.match(/^==\s*([A-Z]{2})\s*—/);
    if (h) {
      pushRow();
      flushTable();
      section = h[1];
      continue;
    }
    if (line.startsWith("{|")) {
      pushRow();
      flushTable();
      table = { headers: null, rows: [] };
      row = null;
      continue;
    }
    if (!table) continue;
    if (line.startsWith("|}")) {
      pushRow();
      flushTable();
      continue;
    }
    if (line.startsWith("|-")) {
      pushRow();
      row = [];
      continue;
    }
    if (line.startsWith("|+")) continue;
    if (line.startsWith("|") || line.startsWith("!")) {
      if (!row) row = [];
      row.push(...splitCells(line));
      continue;
    }
    // continuation of the previous cell
    if (row && row.length && line.trim() && !line.startsWith("{{")) {
      row[row.length - 1] += " " + line.trim();
    }
  }
  pushRow();
  flushTable();

  return { docs, skipped };
};

// ---------------------------------------------------------------- Vahan (ALL.txt) - gaps மட்டும்
const VAHAN_LINE = /^(.*?)\s+-\s+(\S+?)\(\s*\d{1,2}-[A-Za-z]{3}-\d{4}\s*\)\s*$/;
const NOISE_WORDS =
  /\b(REGIONAL TRANSPORT OFFICE|UNIT OFFICE|MVI OFFICE|RTO OFFICE|RTO|RTA|ARTO|SRTO|DTO|UO)\b/g;
const STA_RE = /STATE TRANSPORT AUTHORITY|TRANSPORT COMMISSIONER/i;

const parseVahan = (text) => {
  const docs = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.trim().match(VAHAN_LINE);
    if (!m) continue;
    const officeName = collapse(m[1]);
    const cm = m[2].toUpperCase().match(/^([A-Z]{2})(\d{1,3})$/);
    if (!cm || !officeName || /^-+$/.test(officeName) || STA_RE.test(officeName)) continue;
    const state = stateByCode.get(cm[1]);
    if (!state) continue;
    if (!INCLUDE_3DIGIT && cm[2].length === 3) continue;
    const city = titleCase(
      collapse(officeName.replace(/\([^)]*\)/g, " ").replace(NOISE_WORDS, " ").replace(/[^A-Za-z ]/g, " "))
    );
    if (!city) continue;
    const code = normCode(cm[1], cm[2], "");
    docs.push({
      stateName: state.stateName,
      stateCode: state.stateCode,
      officeName,
      city,
      district: null,
      registrationCodes: [code],
      source: "vahan",
    });
  }
  return docs;
};

// ---------------------------------------------------------------- build
const build = (wikiText, vahanText, stateFilter) => {
  const { docs: wikiDocs, skipped } = parseWiki(wikiText);
  const all = new Map(wikiDocs);
  let fromVahan = 0;
  for (const d of parseVahan(vahanText || "")) {
    const code = d.registrationCodes[0];
    if (!all.has(code)) {
      all.set(code, d);
      fromVahan++;
    }
  }
  const docs = [...all.values()].filter((d) => stateFilter === "ALL" || d.stateCode === stateFilter);
  return { docs, skipped, fromVahan };
};

const main = async () => {
  const args = process.argv.slice(2);
  const dry = args.includes("--dry");
  const reset = args.includes("--reset");
  const stateArg = (args.find((a) => a.startsWith("--state=")) || "--state=ALL").split("=")[1].toUpperCase();
  const show = (args.find((a) => a.startsWith("--show=")) || "").split("=")[1];

  if (stateArg !== "ALL" && !stateByCode.has(stateArg)) {
    console.error(`Unknown state code: ${stateArg}`);
    process.exit(1);
  }
  if (!fs.existsSync(WIKI_FILE)) {
    console.error(`wiki file இல்ல: ${WIKI_FILE}`);
    process.exit(1);
  }

  const wikiText = fs.readFileSync(WIKI_FILE, "utf8");
  const vahanText = fs.existsSync(VAHAN_FILE) ? fs.readFileSync(VAHAN_FILE, "utf8") : "";
  const { docs, skipped, fromVahan } = build(wikiText, vahanText, stateArg);

  const perState = {};
  docs.forEach((d) => (perState[d.stateCode] = (perState[d.stateCode] || 0) + 1));
  console.log(`State: ${stateArg} | total codes: ${docs.length} (Vahan gap-fill: ${fromVahan})`);
  console.log(Object.entries(perState).map(([k, v]) => `${k}:${v}`).join("  "));
  const missing = statesData.map((s) => s.stateCode).filter((c) => !perState[c]);
  if (stateArg === "ALL" && missing.length) console.log(`Data இல்லாத states: ${missing.join(", ")}`);

  if (skipped.length) {
    console.log(`Skipped wiki rows (${skipped.length}):`);
    skipped.slice(0, 40).forEach((s) => console.log(`  [${s.reason}] ${s.code}  ${s.text}`));
  }

  if (show) {
    const want = show.toUpperCase().replace(/[^A-Z0-9]/g, "");
    console.log(docs.filter((d) => d.registrationCodes[0] === want));
  }

  if (dry) {
    console.log("--dry: DB-ல எதுவும் எழுதல.");
    return;
  }
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI set பண்ணல.");
    process.exit(1);
  }

  const mongoose = require("mongoose");
  const RTO = require("../model/RTO.model");
  // DB பேர்: --db=carivo அல்லது DB_NAME; இல்லன்னா URI-ல இருக்கறது
  const dbArg = (args.find((a) => a.startsWith("--db=")) || "").split("=")[1];
  const dbName = dbArg || process.env.DB_NAME;
  await mongoose.connect(process.env.MONGO_URI, dbName ? { dbName } : {});
  console.log(`Connected DB: ${mongoose.connection.name}`);

  if (reset) {
    const filter = stateArg === "ALL" ? {} : { stateCode: stateArg };
    const del = await RTO.deleteMany(filter);
    console.log(`Reset: ${del.deletedCount} பழைய records அழிக்கப்பட்டன.`);
  }

  const ops = docs.map(({ source, ...doc }) => ({
    updateOne: {
      filter: { stateCode: doc.stateCode, registrationCodes: doc.registrationCodes[0] },
      update: { $set: doc },
      upsert: true,
    },
  }));

  const result = await RTO.bulkWrite(ops, { ordered: false });
  console.log(
    `Done. upserted: ${result.upsertedCount}, modified: ${result.modifiedCount}, matched: ${result.matchedCount}`
  );
  await mongoose.disconnect();
};

if (require.main === module) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = { parseWiki, parseVahan, build, clean, cityFromOffice };