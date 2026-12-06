import mongoose from "mongoose";
import { ensureSaleIndexes } from "../modules/sales/sale.model.js";
import { ensureWebinarFollowUpIndexes } from "../modules/webinars/webinarFollowUpDelivery.model.js";

const connectDB = async () => {
  try {
    const conn = await mongoose.connect(process.env.MONGO_URI);
    await ensureSaleIndexes();
    await ensureWebinarFollowUpIndexes();
    console.log(`MongoDB connected: ${conn.connection.host}`);
  } catch (error) {
    console.error(`MongoDB connection error: ${error.message}`);
    process.exit(1);
  }
};

export default connectDB;
