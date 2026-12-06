import multer from "multer";
import cloudinary from "../../utils/cloudinary.js";

const acceptedTypes = new Map([
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".png", "image/png"],
  [".webp", "image/webp"],
]);

const cloudinaryImageStorage = {
  _handleFile(_req, file, callback) {
    let completed = false;
    const complete = (...args) => {
      if (completed) return;
      completed = true;
      if (args[0] && !args[0].status) args[0].status = 502;
      callback(...args);
    };
    const uploadStream = cloudinary.uploader.upload_stream(
      { folder: "marthington_webinar_covers", resource_type: "image" },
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
    const publicId = file.cloudinaryResult?.public_id;
    if (!publicId) return callback(null);
    cloudinary.uploader.destroy(publicId, { resource_type: "image" }, callback);
  },
};

export const uploadWebinarCover = multer({
  storage: cloudinaryImageStorage,
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter(_req, file, callback) {
    const extension = file.originalname.slice(file.originalname.lastIndexOf(".")).toLowerCase();
    if (acceptedTypes.get(extension) !== file.mimetype) {
      const error = new Error("Choose a JPG, PNG, or WebP image file.");
      error.status = 400;
      callback(error);
      return;
    }
    callback(null, true);
  },
}).single("image");
