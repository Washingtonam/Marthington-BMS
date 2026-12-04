import axios from "axios";

// Access the secret key from environment variables
const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;

// Helper to validate the secret key exists before making calls
const validateConfig = () => {
  if (!PAYSTACK_SECRET) {
    throw new Error("Paystack Secret Key is missing in environment variables.");
  }
};

const redactPaymentReference = (message, reference) => (
  reference ? String(message).split(String(reference)).join("[redacted]") : String(message)
);

// ======================================
// INITIALIZE PAYMENT - METADATA EXPLICIT
// ======================================
export const initializePayment = async ({ email, amount, metadata, callback_url, currency = "NGN", reference }) => {
  try {
    validateConfig();

    if (!metadata || typeof metadata !== 'object') {
      throw new Error("Metadata object is required and must be an object");
    }

    let paymentMetadata;
    if (metadata.type === "webinar_offer") {
      if (!metadata.webinarId || !metadata.attendeeId) {
        throw new Error("Webinar metadata requires webinarId and attendeeId.");
      }
      paymentMetadata = {
        type: "webinar_offer",
        webinarId: metadata.webinarId,
        attendeeId: metadata.attendeeId
      };
    } else if (metadata.scope === "remote_jobs") {
      if (!metadata.accessId) {
        throw new Error("Metadata.accessId is required for remote jobs payment tracking");
      }
      paymentMetadata = { scope: "remote_jobs", accessId: metadata.accessId };
    } else {
      if (!metadata.businessId) {
        throw new Error("Metadata.businessId is required for transaction tracking");
      }
      if (!metadata.billingCycle) {
        throw new Error("Metadata.billingCycle is required for transaction tracking");
      }
      paymentMetadata = {
        businessId: metadata.businessId,
        billingCycle: metadata.billingCycle
      };
    }

    console.log("[paystack.initializePayment] Explicit metadata validated", {
      scope: paymentMetadata.scope || "subscription",
      emailProvided: Boolean(email),
      amount,
      currency
    });

    const payload = {
      email,
      amount, // Must be multiplied by 100 in the controller (in subunits)
      currency,
      callback_url,
      metadata: paymentMetadata,
      ...(reference ? { reference } : {})
    };

    console.log("[paystack.initializePayment] Sending payment initialization payload", {
      referenceProvided: Boolean(reference),
      emailProvided: Boolean(email),
      amount,
      currency,
      scope: paymentMetadata.scope || "subscription"
    });

    const response = await axios.post(
      "https://api.paystack.co/transaction/initialize",
      payload,
      {
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET}`,
          "Content-Type": "application/json",
        },
      }
    );

    // Paystack returns data in a nested 'data' object
    const transactionData = response.data.data;

    console.log("[paystack.initializePayment] ✅ Response from Paystack received", {
      referencePresent: Boolean(transactionData.reference),
      accessCodePresent: Boolean(transactionData.access_code),
      authorizationUrl: transactionData.authorization_url ? "✅ Present" : "❌ Missing",
      metadataPreserved: transactionData.metadata ? "✅ Yes" : "❌ No"
    });

    return transactionData;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    const safeMessage = redactPaymentReference(message, reference);
    console.error("❌ Paystack Initialization Error:", safeMessage);
    console.error("❌ Paystack initialization details:", {
      status: error.response?.status,
      code: error.code,
      message: safeMessage
    });
    throw new Error(`Payment Initialization Failed: ${safeMessage}`);
  }
};

// ======================================
// VERIFY PAYMENT - METADATA EXPLICIT EXTRACTION
// ======================================
export const verifyPayment = async (reference) => {
  try {
    validateConfig();

    console.log("[paystack.verifyPayment] 🔍 Verifying transaction reference", { referenceProvided: Boolean(reference) });

    const response = await axios.get(
      `https://api.paystack.co/transaction/verify/${reference}`,
      {
        headers: {
          Authorization: `Bearer ${PAYSTACK_SECRET}`,
        },
      }
    );

    const transactionData = response.data.data;

    // 🔥 EXPLICIT METADATA EXTRACTION FROM RESPONSE
    const extractedMetadata = transactionData.metadata || {};
    const isShopPayment = ["shop_order", "shop_delivery_fee"].includes(extractedMetadata.type);
    const isRemoteJobsPayment = extractedMetadata.scope === "remote_jobs";
    const isWebinarPayment = extractedMetadata.type === "webinar_offer";
    const { businessId, billingCycle } = extractedMetadata;

    console.log("[paystack.verifyPayment] ✅ Transaction verified", {
      referencePresent: Boolean(transactionData.reference),
      status: transactionData.status,
      amount: transactionData.amount,
      amountInNaira: `${(transactionData.amount / 100).toLocaleString('en-NG', { style: 'currency', currency: 'NGN' })}`,
      metadataType: extractedMetadata.scope || extractedMetadata.type || "subscription",
      ...(isShopPayment || isRemoteJobsPayment ? {} : {
        metadataExtracted: {
          businessId: businessId ? "✅ Present" : "❌ Missing",
          billingCycle: billingCycle ? `✅ ${billingCycle}` : "❌ Missing"
        }
      })
    });

    if (!isShopPayment && !isRemoteJobsPayment && !isWebinarPayment && (!businessId || !billingCycle)) {
      console.error("❌ [paystack.verifyPayment] CRITICAL: Metadata keys missing from response", {
        businessId: businessId || "MISSING",
        billingCycle: billingCycle || "MISSING",
        allMetadata: extractedMetadata
      });
    }

    return transactionData;
  } catch (error) {
    const message = error.response?.data?.message || error.message;
    const safeMessage = redactPaymentReference(message, reference);
    console.error("❌ Paystack Verification Error:", safeMessage);
    console.error("❌ Paystack verification details:", {
      status: error.response?.status,
      code: error.code,
      message: safeMessage
    });
    throw new Error(`Payment Verification Failed: ${safeMessage}`);
  }
};

export const createRefund = async ({ transaction, amount, merchantNote, customerNote }) => {
  validateConfig();
  if (!transaction || !Number.isSafeInteger(amount) || amount <= 0) {
    throw new Error("A valid Paystack transaction reference and refund amount are required.");
  }

  try {
    const response = await axios.post(
      "https://api.paystack.co/refund",
      { transaction, amount, merchant_note: merchantNote, customer_note: customerNote },
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`,
          "Content-Type": "application/json"
        }
      }
    );
    return response.data.data;
  } catch (error) {
    const refundError = new Error(error.response?.data?.message || error.message || "Paystack refund request failed.");
    refundError.statusCode = error.response?.status;
    throw refundError;
  }
};

export const getRefund = async (refundId) => {
  validateConfig();
  if (!refundId) throw new Error("A Paystack refund ID is required.");

  try {
    const response = await axios.get(
      `https://api.paystack.co/refund/${encodeURIComponent(refundId)}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`
        }
      }
    );
    return response.data.data;
  } catch (error) {
    const refundError = new Error(error.response?.data?.message || error.message || "Could not retrieve Paystack refund status.");
    refundError.statusCode = error.response?.status;
    throw refundError;
  }
};