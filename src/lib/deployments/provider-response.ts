import { NextResponse } from "next/server";
import { DeploymentProvider } from "@/generated/prisma/client";
import { RenderApiError } from "./render";
import { VercelApiError } from "./vercel";

export function parseProvider(provider: string): DeploymentProvider | null {
  if (provider === "vercel") {
    return DeploymentProvider.VERCEL;
  }

  if (provider === "render") {
    return DeploymentProvider.RENDER;
  }

  return null;
}

export function isTrustedOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  const appUrl = process.env.APP_URL;

  if (!origin || !appUrl) {
    return false;
  }

  try {
    return origin === new URL(appUrl).origin;
  } catch {
    return false;
  }
}

export function providerErrorResponse(error: unknown) {
  if (error instanceof RenderApiError || error instanceof VercelApiError) {
    if (error.status === 401) {
      return NextResponse.json(
        {
          success: false,
          message: "Invalid or revoked provider token",
        },
        { status: 400 },
      );
    }

    if (error.status === 403) {
      return NextResponse.json(
        {
          success: false,
          message: "Insufficient provider permissions",
        },
        { status: 403 },
      );
    }

    if (error.status === 429) {
      return NextResponse.json(
        {
          success: false,
          message: "Provider rate limit exceeded",
        },
        { status: 429 },
      );
    }

    return NextResponse.json(
      {
        success: false,
        message: "Provider API request failed",
      },
      { status: 502 },
    );
  }

  return NextResponse.json(
    {
      success: false,
      message: "Unable to complete integration request",
    },
    { status: 500 },
  );
}
