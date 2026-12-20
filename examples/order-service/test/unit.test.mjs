import test from "node:test";
import assert from "node:assert/strict";
import { createOrderService } from "../src/orders/service.mjs";
test("separate keys create independent orders", () => {
  const svc = createOrderService();
  for (const key of ["a", "b"]) svc.submit(key, { sku: "A", quantity: 1 });
  assert.equal(svc.list().length, 2);
});
