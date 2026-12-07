/** One order-page custom invoice per order. Other document workflows own their own keys. */
export const getOrderInvoiceKey = (orderId: string) => `order-invoice:${orderId}`;
