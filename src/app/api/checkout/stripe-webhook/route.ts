/**
 * POST /api/checkout/stripe-webhook — the store's original webhook URL,
 * kept so the existing Stripe endpoint keeps working. It runs the same
 * handler as /api/webhooks/stripe (gifts, subscriptions and the store).
 */
export { POST } from "../../webhooks/stripe/route";
