import { NextRequest, NextResponse } from "next/server";
import {
  createAdminToken,
  SESSION_COOKIE_NAME,
  isAllowedAdminEmail,
  timingSafeCompare,
} from "@/lib/adminAuth";
import { checkRateLimit } from "@/lib/rateLimit";

export async function POST(req: NextRequest) {
  try {
    // Brute force rate limiting: 5 attempts per 15 minutes per IP
    const rateLimit = checkRateLimit(req, {
      maxRequests: 5,
      windowSeconds: 15 * 60,
      keyPrefix: "admin-login",
    });

    if (!rateLimit.allowed) {
      return NextResponse.json(
        {
          success: false,
          error: `Too many login attempts. Please try again after ${Math.ceil(
            (rateLimit.retryAfterSeconds || 60) / 60
          )} minutes.`,
        },
        {
          status: 429,
          headers: {
            "Retry-After": String(rateLimit.retryAfterSeconds || 900),
          },
        }
      );
    }

    const { email, password } = await req.json();

    if (!email || !password) {
      return NextResponse.json(
        { success: false, error: "Email and password are required." },
        { status: 400 }
      );
    }

    const cleanEmail = String(email).trim().toLowerCase();
    const isAuthorizedAdmin = isAllowedAdminEmail(cleanEmail);
    const configuredPassword = process.env.ADMIN_PASSWORD || "NewSaiCar@2025";
    const isPasswordValid =
      typeof password === "string" && timingSafeCompare(password, configuredPassword);

    if (!isAuthorizedAdmin || !isPasswordValid) {
      return NextResponse.json(
        { success: false, error: "Invalid admin credentials." },
        { status: 401 }
      );
    }

    const token = await createAdminToken(cleanEmail);

    const response = NextResponse.json({
      success: true,
      email: cleanEmail,
      message: "Admin authenticated successfully via Resilient Failover Engine.",
    });

    response.cookies.set({
      name: SESSION_COOKIE_NAME,
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      maxAge: 7 * 24 * 60 * 60, // 7 days
      path: "/",
    });

    return response;
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message || "Authentication error." },
      { status: 500 }
    );
  }
}
