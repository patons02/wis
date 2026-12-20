// Intentionally broken baseline. The demo applies the fix to a temporary copy.
export function createOrderService() {
  const orders = new Map();
  return {
    submit(key, payload) {
      const order = { id: orders.size + 1, ...payload };
      orders.set(order.id, order);
      return { status: 201, order };
    },
    list: () => Array.from(orders.values()),
  };
}
