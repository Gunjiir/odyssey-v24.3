import {
  checkoutSchema,
  shippingAddressSchema,
  type CheckoutPayload
} from "./checkout.schema.js";

// Compatibility aliases matching print V1 integration spec.
export const ShippingAddressSchema = shippingAddressSchema;
export const CheckoutSchema = checkoutSchema;
export type CheckoutPrintPayload = CheckoutPayload;

