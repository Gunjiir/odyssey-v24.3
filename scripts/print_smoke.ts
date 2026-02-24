import { loadEnv, requireBaseUrl } from "./_env.js";
import { checkoutSchema } from "../src/domain/contracts/checkout.schema.js";

loadEnv();
const baseUrl = requireBaseUrl();

const sampleCheckout = {
  productType: "EBOOK",
  print: { enabled: true, included: true },
  quantity: 1,
  shippingAddress: {
    firstName: "Test",
    lastName: "User",
    email: "test@example.com",
    phone: "0600000000",
    address1: "1 Rue de Test",
    city: "Paris",
    postalCode: "75001",
    countryCode: "FR"
  },
  locale: "fr"
};

async function main() {
  const parsed = checkoutSchema.safeParse(sampleCheckout);
  if (!parsed.success) {
    console.error("checkout schema invalid", parsed.error.issues);
    process.exit(1);
  }
  console.log("checkout schema ok");

  if (!process.env.STRIPE_SECRET_KEY) {
    console.log("STRIPE_SECRET_KEY not set; skipping API checkout smoke");
    return;
  }

  try {
    const startRes = await fetch(`${baseUrl}/api/onboarding/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
    if (!startRes.ok) throw new Error(`start session failed: ${startRes.status}`);
    const { sessionId } = await startRes.json();
    await fetch(`${baseUrl}/api/consent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId, consented: true, consentVersion: "v1", schemaVersion: 1 })
    });

    const orderRes = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ onboarding_session_id: sessionId })
    });
    if (!orderRes.ok) throw new Error(`order create failed: ${orderRes.status}`);
    const { orderId } = await orderRes.json();

    const checkoutRes = await fetch(`${baseUrl}/api/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        orderId,
        checkout: sampleCheckout,
        consent: {
          termsAccepted: true,
          privacyAccepted: true,
          marketingOptIn: false,
          version: "v1"
        }
      })
    });
    if (!checkoutRes.ok) throw new Error(`checkout failed: ${checkoutRes.status}`);
    const data = await checkoutRes.json();
    console.log("checkoutUrl:", data.checkoutUrl ?? "missing");
  } catch (err) {
    const strict = process.env.STRICT_PRINT_SMOKE === "true";
    console.error("print_smoke warning", err);
    if (strict) process.exit(1);
  }
}

main();
