import { NextResponse } from "next/server";
import { rateLimited } from "@/lib/rate-limit";

/** 429 when the caller is over the rule's limit, else null. */
export const limited = rateLimited;

export const unavailable = () => NextResponse.json({ error: "unavailable" }, { status: 503 });
