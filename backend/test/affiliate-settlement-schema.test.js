import test from "node:test";
import assert from "node:assert/strict";
import PayoutRequest from "../src/modules/affiliates/payoutRequest.model.js";
import WithdrawalHistory from "../src/modules/affiliates/withdrawalHistory.model.js";
import AffiliatePayout from "../src/modules/affiliates/affiliatePayout.model.js";

test("affiliate settlement records use the canonical withdrawal history contract", () => {
  assert.deepEqual(
    PayoutRequest.schema.path("status").enumValues,
    ["pending", "processing", "approved", "paid", "rejected"]
  );
  assert.ok(PayoutRequest.schema.path("reservationRecorded"));
  assert.ok(PayoutRequest.schema.path("transferReference"));
  assert.ok(PayoutRequest.schema.path("processedBy"));
  assert.ok(PayoutRequest.schema.indexes().some(([fields, options]) => fields.requestKey === 1 && options.unique && options.sparse));
  assert.ok(WithdrawalHistory.schema.path("payoutRequestId"));
  assert.ok(WithdrawalHistory.schema.path("transferReference"));
  assert.ok(WithdrawalHistory.schema.path("processedBy"));
  assert.ok(
    WithdrawalHistory.schema.indexes().some(
      ([fields, options]) => fields.payoutRequestId === 1 && options.unique && options.sparse
    )
  );
  assert.equal(AffiliatePayout.schema.path("business").options.default, null);
});