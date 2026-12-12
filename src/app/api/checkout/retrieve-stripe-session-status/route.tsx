import { NextResponse } from 'next/server';
import { getEnvironment } from '@/lib/environment.server';
import { rateLimited } from '@/lib/rate-limit';
import { RATE_LIMITS } from '@/lib/platform/rate-limit';
import Stripe from 'stripe';
import { createLogger } from '@/lib/platform/log';

const log = createLogger('store.checkout');

/**
 * Get Stripe Session Status
 * GET /api/checkout/retrieve-stripe-session-status?session_id=SESSION_ID
 */
export async function GET(request: Request) {
    try {
        // 30 status lookups per IP per 10 minutes.
        const limited = await rateLimited(request, RATE_LIMITS.statusLookup);
        if (limited) return limited;

        const { stripeSecretKey } = getEnvironment();

        if (!stripeSecretKey) {
            return NextResponse.json({ error: 'Stripe is not configured.' }, { status: 500 });
        }

        const { searchParams } = new URL(request.url);
        const sessionId = searchParams.get('session_id');

        if (!sessionId || !/^cs_[A-Za-z0-9_]{10,200}$/.test(sessionId)) {
            return NextResponse.json({ error: 'Session ID is required' }, { status: 400 });
        }

        const stripe = new Stripe(stripeSecretKey, {

        });
        const session = await stripe.checkout.sessions.retrieve(sessionId);

        return NextResponse.json({
            status: session.status,
            customer_email: session.customer_details?.email || '',
        });
    } catch (error) {
        log.error('Retrieve session status error', { error: error });
        return NextResponse.json(
            {
                error: 'Failed to retrieve session status',
            },
            { status: 500 },
        );
    }
}

export async function OPTIONS() {
    return new NextResponse(null, {
        status: 204,
        headers: {
            Allow: 'GET,OPTIONS',
        },
    });
}