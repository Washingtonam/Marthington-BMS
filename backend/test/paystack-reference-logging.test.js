import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";

test("Paystack logs never contain payment references or access codes", async () => {
  const originalSecret = process.env.PAYSTACK_SECRET_KEY;
  const originalPost = axios.post;
  const originalGet = axios.get;
  const originalLog = console.log;
  const originalError = console.error;
  const reference = "remote-jobs-log-secret-123";
  const accessCode = "private-access-code";
  const logs = [];

  process.env.PAYSTACK_SECRET_KEY = "test-paystack-secret";
  console.log = (...args) => logs.push(args);
  console.error = (...args) => logs.push(args);

  try {
    const { initializePayment, verifyPayment } = await import(
      `../src/modules/payments/paystack.service.js?redaction=${Date.now()}`
    );

    axios.post = async () => ({
      data: {
        data: {
          reference,
          access_code: accessCode,
          authorization_url: "https://checkout.paystack.com/example",
          metadata: { scope: "remote_jobs", accessId: "access-id" }
        }
      }
    });
    axios.get = async () => ({
      data: {
        data: {
          reference,
          status: "success",
          amount: 250000,
          currency: "NGN",
          metadata: { scope: "remote_jobs", accessId: "access-id" }
        }
      }
    });

    await initializePayment({
      email: "buyer@example.com",
      amount: 250000,
      reference,
      callback_url: "https://example.com/#/remote-jobs",
      metadata: { scope: "remote_jobs", accessId: "access-id" }
    });
    await verifyPayment(reference);

    axios.post = async () => {
      throw new Error(`Initialization failed for ${reference}`);
    };
    await assert.rejects(
      initializePayment({
        email: "buyer@example.com",
        amount: 250000,
        reference,
        callback_url: "https://example.com/#/remote-jobs",
        metadata: { scope: "remote_jobs", accessId: "access-id" }
      }),
      /\[redacted\]/
    );

    axios.get = async () => {
      throw new Error(`Verification failed for ${reference}`);
    };
    await assert.rejects(verifyPayment(reference), /\[redacted\]/);

    const serializedLogs = JSON.stringify(logs);
    assert.equal(serializedLogs.includes(reference), false);
    assert.equal(serializedLogs.includes(accessCode), false);
    assert.equal(serializedLogs.includes("buyer@example.com"), false);
  } finally {
    process.env.PAYSTACK_SECRET_KEY = originalSecret;
    axios.post = originalPost;
    axios.get = originalGet;
    console.log = originalLog;
    console.error = originalError;
  }
});
