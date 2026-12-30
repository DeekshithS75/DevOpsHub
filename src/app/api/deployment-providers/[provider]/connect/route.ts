import { NextRequest, NextResponse } from "next/server";
import { DeploymentProvider } from "@/generated/prisma/client";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/encryption";
import { validateVercelToken } from "@/lib/deployments/vercel";

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const user = await syncAuthenticatedUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { provider } = await params;

    if (provider !== "vercel") {
      return NextResponse.json(
        { error: "Unsupported deployment provider" },
        { status: 400 },
      );
    }

    const body = await request.json();
    const token = body.token;

    if (typeof token !== "string" || !token.trim()) {
      return NextResponse.json(
        { error: "Vercel access token is required" },
        { status: 400 },
      );
    }

    const account = await validateVercelToken(token.trim());

    const encryptedCredentials = encryptSecret(token.trim());

    const connection = await prisma.deploymentProviderConnection.upsert({
      where: {
        userId_provider: {
          userId: user.id,
          provider: DeploymentProvider.VERCEL,
        },
      },
      create: {
        userId: user.id,
        provider: DeploymentProvider.VERCEL,
        encryptedCredentials,
        providerAccountId: account.id,
        providerAccountName: account.username,
      },
      update: {
        encryptedCredentials,
        providerAccountId: account.id,
        providerAccountName: account.username,
        connectedAt: new Date(),
      },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        providerAccountName: true,
        connectedAt: true,
      },
    });

    return NextResponse.json({
      message: "Vercel account connected successfully",
      connection,
    });
  } catch (error) {
    console.error("Vercel connection error:", error);

    const message =
      error instanceof Error ? error.message : "Something went wrong";

    if (message === "Invalid Vercel access token") {
      return NextResponse.json({ error: message }, { status: 401 });
    }

    return NextResponse.json(
      { error: "Failed to connect Vercel account" },
      { status: 500 },
    );
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const user = await syncAuthenticatedUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { provider } = await params;

    if (provider !== "vercel") {
      return NextResponse.json(
        { error: "Unsupported deployment provider" },
        { status: 400 },
      );
    }

    const connection = await prisma.deploymentProviderConnection.deleteMany({
      where: {
        userId: user.id,
        provider: DeploymentProvider.VERCEL,
      },
    });

    return NextResponse.json({
      message: connection.count
        ? "Vercel account disconnected successfully"
        : "Vercel account was not connected",
      disconnected: connection.count > 0,
    });
  } catch (error) {
    console.error("Vercel disconnection error:", error);

    return NextResponse.json(
      { error: "Failed to disconnect Vercel account" },
      { status: 500 },
    );
  }
}
