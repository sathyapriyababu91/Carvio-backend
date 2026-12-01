/**
 * CARIVO - vehicle listing check
 *
 *   node scripts/checkCars.js                  -> READ ONLY: every listing with its status and expiry date
 *   node scripts/checkCars.js --extend=30      -> expired listings: status ACTIVE, expiry = today + 30 days
 *   node scripts/checkCars.js --db=carivo      -> DB name (only if it is not in MONGO_URI)
 *
 * Only the "Cars" collection is read. --extend changes only listings that
 * have already expired; listings that are still valid are never touched.
 */
const dns = require("dns");

try {
  require("dotenv").config();
} catch (_) {
  /* dotenv இல்லன்னாலும் பரவாயில்ல */
}

try {
  dns.setServers(["8.8.8.8", "1.1.1.1"]);
} catch (_) {
  /* பரவாயில்ல */
}

const mongoose = require("mongoose");

const day = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "-" : date.toISOString().slice(0, 10);
};

const main = async () => {
  const args = process.argv.slice(2);
  const arg = (name) => (args.find((a) => a.startsWith(`--${name}=`)) || "").split("=")[1];

  const extendDays = arg("extend") ? Number(arg("extend")) : 0;
  const dbName = arg("db") || process.env.DB_NAME;

  if (arg("extend") && !(extendDays > 0)) {
    console.error("--extend=30 போல நாட்களின் எண்ணை கொடுங்க.");
    process.exit(1);
  }
  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI set பண்ணல.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI, dbName ? { dbName } : {});
  console.log(`Connected DB: ${mongoose.connection.name}`);

  const db = mongoose.connection.db;
  const names = (await db.listCollections().toArray()).map((c) => c.name);

  const colName =
    names.find((n) => n.toLowerCase() === "cars") ||
    names.find((n) => /car/i.test(n) && !/chat|message|favour/i.test(n));

  if (!colName) {
    console.log("Cars collection கிடைக்கல. இந்த DB-ல இருப்பவை:", names.join(", ") || "(எதுவும் இல்ல)");
    await mongoose.disconnect();
    return;
  }

  const col = db.collection(colName);
  const cars = await col
    .find({})
    .project({ title: 1, brand: 1, modelName: 1, vehicleType: 1, status: 1, expiresAt: 1, createdAt: 1 })
    .sort({ createdAt: -1 })
    .toArray();

  const now = new Date();
  const isExpired = (car) =>
    car.status === "EXPIRED" || (car.expiresAt && new Date(car.expiresAt) < now);

  console.log(`Collection: ${colName} | total listings: ${cars.length}`);

  const byStatus = {};
  cars.forEach((car) => {
    const key = car.status || "(no status)";
    byStatus[key] = (byStatus[key] || 0) + 1;
  });
  console.log("By status:", JSON.stringify(byStatus));

  const expired = cars.filter(isExpired);
  console.log(`Expired (status EXPIRED or expiry date passed): ${expired.length}`);

  console.log("\n#  type                 status        posted      expires     title");
  cars.slice(0, 60).forEach((car, index) => {
    const title = car.title || `${car.brand || ""} ${car.modelName || ""}`.trim() || "-";
    console.log(
      `${String(index + 1).padEnd(3)}${String(car.vehicleType || "-").padEnd(21)}${String(car.status || "-").padEnd(14)}` +
        `${day(car.createdAt).padEnd(12)}${day(car.expiresAt).padEnd(12)}${title}${isExpired(car) ? "   <- EXPIRED" : ""}`
    );
  });
  if (cars.length > 60) console.log(`... மேலும் ${cars.length - 60} உள்ளன`);

  if (extendDays > 0) {
    if (!expired.length) {
      console.log("\nExpire ஆனவை எதுவும் இல்ல, எதுவும் மாற்றப்படல.");
    } else {
      const newExpiry = new Date(Date.now() + extendDays * 24 * 60 * 60 * 1000);
      const result = await col.updateMany(
        { _id: { $in: expired.map((car) => car._id) } },
        { $set: { status: "ACTIVE", expiresAt: newExpiry } }
      );
      console.log(`\n${result.modifiedCount} listings மீண்டும் ACTIVE ஆனது. புதிய expiry: ${day(newExpiry)}`);
    }
  } else if (expired.length) {
    console.log("\nExpire ஆனவற்றை மீண்டும் ACTIVE ஆக்க: node scripts/checkCars.js --extend=30");
  }

  await mongoose.disconnect();
};

main().catch((err) => {
  console.error(err);
  process.exit(1);
});