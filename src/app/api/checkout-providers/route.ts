import { NextResponse } from "next/server";
import { fetchCheckoutProviders } from "@/lib/sanity-content";
import { createLogger } from "@/lib/platform/log";

const log = createLogger("store.checkout");

export async function GET() {
  try {
    const providers = await fetchCheckoutProviders();

    // Filter to only enabled providers
    const enabledProviders = providers.filter((provider) => provider.enabled);

    return NextResponse.json({
      success: true,
      data: enabledProviders,
    });
  } catch (error) {
    log.error('checkout providers failed', { error });
    return NextResponse.json(
      {
        success: false,
        error: "Failed to fetch checkout providers",
      },
      { status: 500 },
    );
  }
}
