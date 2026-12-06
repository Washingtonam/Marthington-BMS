import mongoose from "mongoose";

const saleItemSchema = new mongoose.Schema(
  {
    // 🔥 SUPPORT PRODUCT OR SERVICE
    itemType: {
      type: String,
      enum: ["product", "service"],
      default: "product"
    },

    // 🔥 OPTIONAL PRODUCT LINK
    product: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Product",
      default: null
    },

    // 🔥 SERVICE NAME SNAPSHOT
    serviceName: {
      type: String,
      default: ""
    },

    serviceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Service",
      default: null
    },

    duration: {
      type: Number,
      default: 0,
      min: 0
    },

    durationUnit: {
      type: String,
      enum: ["seconds", "minutes", "hours", "days"],
      default: "minutes"
    },

    frequency: {
      type: String,
      enum: ["once", "daily", "weekly", "monthly", "twice_yearly", "yearly"],
      default: "once"
    },

    serviceStartedAt: {
      type: Date,
      default: null
    },

    serviceEndsAt: {
      type: Date,
      default: null
    },

    // 🔥 ITEM NAME SNAPSHOT
    name: {
      type: String,
      required: true
    },

    serialNumber: {
      type: String,
      default: ""
    },

    note: {
      type: String,
      default: ""
    },

    quantity: {
      type: Number,
      required: true,
      min: 1
    },

    costPrice: {
      type: Number,
      default: 0
    },

    supplier: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Supplier",
      default: null
    },

    supplierName: {
      type: String,
      default: ""
    },

    // 🔥 IMMUTABLE SALE PRICE
    sellingPrice: {
      type: Number,
      required: true,
      default: 0
    },

    // 🔥 ITEM TOTAL SNAPSHOT
    total: {
      type: Number,
      default: 0
    }
  },
  { _id: false }
);

const salePaymentSchema = new mongoose.Schema(
  {
    method: {
      type: String,
      enum: ["cash", "card", "bank_transfer", "other"],
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0.01
    },
    reference: {
      type: String,
      default: ""
    }
  },
  { _id: false }
);

const saleSchema = new mongoose.Schema(
  {
    items: {
      type: [saleItemSchema],

      required: true,

      validate: [
        (val) => val.length > 0,
        "Sale must have at least one item"
      ]
    },

    totalAmount: {
      type: Number,
      required: true,
      default: 0
    },

    paymentMethod: {
      type: String,
      enum: ["cash", "card", "bank_transfer", "credit", "other", "split"],
      default: "cash"
    },

    paymentBreakdown: {
      type: [salePaymentSchema],
      default: []
    },

    paymentReference: {
      type: String,
      default: ""
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "verified", "rejected"],
      default: "pending"
    },

    paymentProof: {
      type: String,
      default: ""
    },

    paymentVerifiedAt: {
      type: Date,
      default: null
    },

    paymentVerifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    paymentUpdatedAt: {
      type: Date,
      default: null
    },

    paymentUpdatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    business: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Business",
      required: true
    },

    branch: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Branch",
      default: null
    },

    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User"
    },

    // 🔥 CUSTOMER SUPPORT
    customerName: {
      type: String,
      default: ""
    },

    customerPhone: {
      type: String,
      default: ""
    },

    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Customer",
      default: null
    },

    // 🔥 LINKED INVOICE
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Invoice",
      default: null
    },

    notes: {
      type: String,
      default: ""
    },

    receiptId: {
      type: String
    },

    status: {
      type: String,
      enum: ["pending", "posted", "reversed"],
      default: "pending",
      index: true
    },

    followUpStatus: {
      type: String,
      enum: ["pending", "contacted", "dismissed"],
      default: "pending",
      index: true
    },

    followUpCompletedAt: {
      type: Date,
      default: null
    },

    clientOperationId: {
      type: String
    },

    isDeleted: {
      type: Boolean,
      default: false,
      index: true
    },

    deletedAt: {
      type: Date,
      default: null
    },

    deletedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    }
  },
  { timestamps: true }
);


// 🔥 PROFIT CALCULATION
saleSchema.virtual("totalProfit").get(function () {

  if (!this.items || !Array.isArray(this.items)) {
    return 0;
  }

  return this.items.reduce((sum, item) => {

    const selling =
      item.sellingPrice || 0;

    const cost =
      item.costPrice || 0;

    const qty =
      item.quantity || 0;

    return (
      sum + (selling - cost) * qty
    );

  }, 0);
});


saleSchema.set("toJSON", {
  virtuals: true
});

saleSchema.set("toObject", {
  virtuals: true
});

saleSchema.index(
  { business: 1, clientOperationId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientOperationId: { $type: "string" } }
  }
);
saleSchema.index(
  { receiptId: 1 },
  {
    unique: true,
    partialFilterExpression: { receiptId: { $type: "string", $gt: "" } }
  }
);
saleSchema.index({ business: 1, customer: 1, createdAt: 1, followUpStatus: 1 });
saleSchema.set("autoIndex", false);

const Sale = mongoose.model(
  "Sale",
  saleSchema
);

export const ensureSaleIndexes = async () => {
  let indexes = [];
  try {
    indexes = await Sale.collection.indexes();
  } catch (error) {
    if (error.code !== 26 && error.codeName !== "NamespaceNotFound") {
      throw error;
    }
  }

  const receiptIdIndex = indexes.find(({ key }) => (
    Object.keys(key).length === 1 && key.receiptId === 1
  ));
  const receiptIdFilter = receiptIdIndex?.partialFilterExpression?.receiptId;
  const hasExpectedReceiptIdIndex = receiptIdIndex?.unique === true
    && receiptIdFilter?.$type === "string"
    && receiptIdFilter?.$gt === "";

  if (!hasExpectedReceiptIdIndex) {
    const duplicateReceiptIds = await Sale.aggregate([
      { $match: { receiptId: { $type: "string", $gt: "" } } },
      { $group: { _id: "$receiptId", count: { $sum: 1 } } },
      { $match: { count: { $gt: 1 } } },
      { $limit: 1 }
    ]).allowDiskUse(true);

    if (duplicateReceiptIds.length) {
      throw new Error(
        `Cannot build the unique receiptId index: duplicate receipt ID "${duplicateReceiptIds[0]._id}" exists.`
      );
    }

    if (receiptIdIndex) {
      await Sale.collection.dropIndex(receiptIdIndex.name);
    }
  }

  const operationIdIndex = indexes.find(({ key }) => (
    key.business === 1 && key.clientOperationId === 1
  ));
  const hasExpectedOperationIdIndex = operationIdIndex?.unique === true
    && operationIdIndex.partialFilterExpression?.clientOperationId?.$type === "string";

  if (operationIdIndex && !hasExpectedOperationIdIndex) {
    await Sale.collection.dropIndex(operationIdIndex.name);
  }

  await Sale.createIndexes();
};

export default Sale;