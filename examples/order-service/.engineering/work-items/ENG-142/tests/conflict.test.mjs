import assert from "node:assert/strict";
import test from "node:test";
import { createOrderService } from "../../../../src/orders/service.mjs";
import order from "../fixtures/order.json" with { type: "json" };
test("conflict leaves original order intact", () => {
  const svc = createOrderService();
  const first = svc.submit("a", order);
  assert.equal(svc.submit("a", { ...order, quantity: 2 }).status, 409);
  assert.deepEqual(svc.list(), [{ id: first.order.id, ...order }]);
});
