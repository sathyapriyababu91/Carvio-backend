
require("dotenv").config();

const mongoose = require("mongoose");
const dbConnection = require("../Config/dbConnection.config");
const RTO = require("../model/RTO.model");
const rtoData = require("../data/rtoData");

const seedRTO = async () => {
  try {
    if (!Array.isArray(rtoData) || rtoData.length === 0) {
      throw new Error("No RTO data found");
    }

    await dbConnection();

    const operations = rtoData.map((item) => {
      const normalized = {
        ...item,
        stateCode: item.stateCode.trim().toUpperCase(),
        vahanOfficeCode: item.vahanOfficeCode.trim().toUpperCase(),
        rtoCode: item.rtoCode
          ? String(item.rtoCode).trim().toUpperCase()
          : null,
      };

      return {
        updateOne: {
          filter: {
            stateCode: normalized.stateCode,
            vahanOfficeCode: normalized.vahanOfficeCode,
          },
          update: { $set: normalized },
          upsert: true,
        },
      };
    });

    const result = await RTO.bulkWrite(operations);

    console.log("RTO data import completed");
    console.log("Total records:", rtoData.length);
    console.log("Inserted:", result.upsertedCount);
    console.log("Modified:", result.modifiedCount);
  } catch (error) {
    console.error("RTO data import failed:", error.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
};

seedRTO();
