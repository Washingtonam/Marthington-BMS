import User from "../users/user.model.js";
import { isActivePartner } from "./partner.utils.js";

const requireActivePartner = async (req, res, next) => {
  try {
    if (!req.user?._id || req.user.role === "super_admin") {
      return res.status(403).json({ message: "Active partner access is required." });
    }

    const user = await User.findById(req.user._id)
      .select("role affiliateCode partnerStatus isActive")
      .lean();
    if (!user || user.isActive === false || !isActivePartner(user)) {
      return res.status(403).json({
        message: "Your partner account is not active.",
        partnerStatus: user?.partnerStatus || (user?.affiliateCode ? "active" : "not_applied")
      });
    }

    req.partner = user;
    return next();
  } catch (error) {
    return next(error);
  }
};

export default requireActivePartner;
