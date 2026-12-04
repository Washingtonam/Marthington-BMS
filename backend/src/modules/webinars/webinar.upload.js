import multer from "multer";
import cloudinary from "../../utils/cloudinary.js";

const acceptedExtensions = new Set([".mp4", ".webm"]);
const acceptedMimeTypes = new Set(["video/mp4", "video/webm", "application/octet-stream"]);

const cloudinaryStorage = {
  _handleFile(_req, file, callback) {
    let completed = false;
    const complete = (...args) => {
      if (completed) return;
      completed = true;
      if (args[0] && !args[0].status) args[0].status = 502;
      callback(...args);
    };
    const uploadStream = cloudinary.uploader.upload_chunked_stream(
      {
        folder: "marthington_webinars",
        resource_type: "video",
        chunk_size: 6 * 1024 * 1024,
      },
      (error, result) => {
        if (error) {
          complete(error);
          return;
        }
        complete(null, { cloudinaryResult: result });
      }
    );

    uploadStream.on("error", complete);
    file.stream.on("error", complete);
    file.stream.pipe(uploadStream);
  },

  _removeFile(_req, file, callback) {
    if (file.cloudinaryResult?.public_id) {
      cloudinary.uploader.destroy(
        file.cloudinaryResult.public_id,
        { resource_type: "video" },
        callback
      );
      return;
    }
    callback(null);
  },
};

export const uploadWebinarVideo = multer({
  storage: cloudinaryStorage,
  limits: { fileSize: 1024 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    const extension = file.originalname.slice(file.originalname.lastIndexOf(".")).toLowerCase();
    if (!acceptedExtensions.has(extension) || !acceptedMimeTypes.has(file.mimetype)) {
      const error = new Error("Only .mp4 and .webm video files are accepted.");
      error.status = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
}).single("video");
