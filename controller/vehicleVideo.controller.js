
const { GoogleGenAI } = require("@google/genai");
const fs = require("fs/promises");
const os = require("os");
const path = require("path");

const { uploadVideo } = require("./video.controller");

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

const GEMINI_MODEL =
  process.env.GEMINI_MODEL || "gemini-2.5-flash";

const ALLOWED_CATEGORIES = [
  "Car",
  "Two Wheeler",
  "Commercial Vehicle",
];

const verifyVehicleVideo = async (req, res) => {
  let tempFilePath = null;
  let geminiFile = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please select a video",
      });
    }

    if (req.file.mimetype !== "video/mp4") {
      return res.status(400).json({
        success: false,
        message: "Only MP4 videos are allowed",
      });
    }

    if (req.file.size > 30 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: "Video must not exceed 30 MB",
      });
    }

    if (!process.env.GEMINI_API_KEY) {
      return res.status(500).json({
        success: false,
        message: "Gemini API key is missing",
      });
    }

    // Temporary video file
    tempFilePath = path.join(
      os.tmpdir(),
      `carvio-${Date.now()}.mp4`
    );

    await fs.writeFile(tempFilePath, req.file.buffer);

    // Upload video to Gemini Files API
    geminiFile = await ai.files.upload({
      file: tempFilePath,
      config: {
        mimeType: "video/mp4",
      },
    });

    if (!geminiFile.name || !geminiFile.uri) {
      throw new Error("Gemini video upload failed");
    }

    // Wait until Gemini finishes processing
    let processedFile = geminiFile;

    for (let attempt = 0; attempt < 30; attempt++) {
      if (processedFile.state === "ACTIVE") {
        break;
      }

      if (processedFile.state === "FAILED") {
        throw new Error("Gemini could not process this video");
      }

      await new Promise((resolve) =>
        setTimeout(resolve, 2000)
      );

      processedFile = await ai.files.get({
        name: geminiFile.name,
      });
    }

    if (processedFile.state !== "ACTIVE") {
      throw new Error("Video processing timed out");
    }

    const prompt = `
You are CARVIO's vehicle video verification system.

Watch and analyze the actual video content.

Only these three vehicle categories are allowed:

1. Car
2. Two Wheeler
3. Commercial Vehicle

A video is acceptable only if its main content clearly shows
a real vehicle belonging to one of these three categories.

Reject videos mainly showing:
- People
- Animals
- Nature
- Movies or entertainment
- Reels or unrelated clips
- Advertisements without a clearly shown vehicle
- Other unrelated content

Do not classify a video based only on its filename,
audio, text, or user's claims.

If the vehicle is unclear, reject it.

Return ONLY valid JSON in this format:

{
  "isVehicle": true,
  "vehicleCategory": "Car",
  "confidence": 0.95,
  "reason": "A passenger car is clearly visible"
}

Rules:
- isVehicle must be true only for an allowed vehicle.
- vehicleCategory must be exactly one of:
  Car, Two Wheeler, Commercial Vehicle, Other.
- If unrelated or unclear, use isVehicle false
  and vehicleCategory Other.
- confidence must be between 0 and 1.
`;

    // Gemini video verification
    const response = await ai.models.generateContent({
      model: GEMINI_MODEL,
      contents: [
        {
          fileData: {
            fileUri: processedFile.uri,
            mimeType: "video/mp4",
          },
        },
        {
          text: prompt,
        },
      ],
      config: {
        responseMimeType: "application/json",
      },
    });

    const result = JSON.parse(response.text || "{}");

    const isApproved =
      result.isVehicle === true &&
      ALLOWED_CATEGORIES.includes(result.vehicleCategory) &&
      Number(result.confidence) >= 0.75;

    if (!isApproved) {
      return res.status(400).json({
        success: false,
        message: "This video is not an approved vehicle video",
        verification: {
          category: result.vehicleCategory || "Other",
          reason: result.reason || "Vehicle verification failed",
        },
      });
    }

    // Only verified videos reach Cloudinary
    return await uploadVideo(req, res);

  } catch (error) {
    console.error("CARVIO VIDEO VERIFICATION ERROR:", error);

    if (!res.headersSent) {
      return res.status(500).json({
        success: false,
        message: "Vehicle video verification failed",
      });
    }

  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {});
    }

    if (geminiFile && geminiFile.name) {
      await ai.files.delete({
        name: geminiFile.name,
      }).catch((error) => {
        console.error("Gemini temporary file cleanup failed:", error);
      });
    }
  }
};

module.exports = { verifyVehicleVideo };
