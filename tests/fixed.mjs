import { isDeepStrictEqual } from "node:util";
export function createOrderService() {
  const orders = new Map();
  return {
    submit(key, payload) {
      const original = orders.get(key);
      if (original)
        return isDeepStrictEqual(original.payload, payload)
          ? { status: 201, order: original.order }
          : { status: 409 };
      const order = { ...payload, id: orders.size + 1 };
      orders.set(key, { order, payload: structuredClone(payload) });
      return { status: 201, order };
    },
    list: () => Array.from(orders.values(), (entry) => entry.order),
  };
}
