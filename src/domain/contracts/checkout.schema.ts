import { z } from "zod";

const countryCodeSchema = z.string().regex(/^[A-Z]{2}$/);

export const shippingAddressSchema = z
  .object({
    firstName: z.string().min(1).max(40),
    lastName: z.string().min(1).max(40),
    email: z.string().email().max(120),
    phone: z.string().max(40).optional(),
    address1: z.string().min(1).max(80),
    address2: z.string().max(80).optional(),
    city: z.string().min(1).max(60),
    postalCode: z.string().min(1).max(20),
    region: z.string().max(60).optional(),
    countryCode: countryCodeSchema
  })
  .strict();

export const checkoutSchema = z
  .object({
    productType: z.enum(["EBOOK", "WORKBOOK", "PACK"]).default("EBOOK"),
    print: z
      .object({
        enabled: z.boolean().default(false),
        included: z.boolean().default(false)
      })
      .strict(),
    shippingAddress: shippingAddressSchema.optional(),
    quantity: z.number().int().min(1).max(3).default(1),
    locale: z.string().optional()
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.print.included && !data.shippingAddress) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["shippingAddress"],
        message: "shippingAddress is required when print.included=true"
      });
    }
  });

export type CheckoutPayload = z.infer<typeof checkoutSchema>;
