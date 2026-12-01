
const cloudinary = require("../Config/cloudinary");

const uploadVideo = async (req, res) => {
  let uploadedPublicId = null;

  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "No video selected",
      });
    }

    if (req.file.mimetype !== "video/mp4") {
      return res.status(400).json({
        success: false,
        message: "Only MP4 videos are allowed",
      });
    }

    const result = await new Promise((resolve, reject) => {
      const stream = cloudinary.uploader.upload_stream(
        {
          resource_type: "video",
          folder: "carvio/videos",
        },
        (error, result) => {
          if (error) {
            reject(error);
          } else {
            resolve(result);
          }
        }
      );

      stream.end(req.file.buffer);
    });

    uploadedPublicId = result.public_id;

    const duration = result.duration;

    if (typeof duration !== "number") {
      throw new Error("Unable to verify video duration");
    }

    if (duration > 40) {
      await cloudinary.uploader.destroy(uploadedPublicId, {
        resource_type: "video",
      });

      return res.status(400).json({
        success: false,
        message: "Video must not exceed 40 seconds",
      });
    }

    res.status(200).json({
      success: true,
      message: "Video uploaded successfully",
      videoUrl: result.secure_url,
      public_id: result.public_id,
      duration: duration,
    });

  } catch (error) {
    console.log("CLOUDINARY VIDEO UPLOAD ERROR:", error);

    if (uploadedPublicId) {
      await cloudinary.uploader.destroy(uploadedPublicId, {
        resource_type: "video",
      }).catch(console.error);
    }

    res.status(500).json({
      success: false,
      message: "Video upload failed",
      error: error.message,
    });
  }
};

module.exports = { uploadVideo };
