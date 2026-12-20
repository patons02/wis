import assert from "node:assert/strict";
import test from "node:test";
import { createOrderService } from "../../../../src/orders/service.mjs";
import order from "../fixtures/order.json" with { type: "json" };
test("retry returns the original order", () => {
  const svc = createOrderService();
  const first = svc.submit("a", order);
  assert.equal(first.status, 201);
  assert.ok(first.order.id);
  assert.deepEqual(svc.submit("a", { ...order }), first);
  assert.deepEqual(svc.list(), [{ id: first.order.id, ...order }]);
});
