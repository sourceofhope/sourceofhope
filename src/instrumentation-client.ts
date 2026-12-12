import { config } from "zod/v4/core";

/*
 * Runs before the app (Next's instrumentation-client). Zod otherwise probes
 * `Function("")` to see whether it may compile validators; the Content
 * Security Policy refuses that (no 'unsafe-eval'), and every visitor's
 * browser would send a violation report for it. Validation works the same.
 */
config({ jitless: true });
