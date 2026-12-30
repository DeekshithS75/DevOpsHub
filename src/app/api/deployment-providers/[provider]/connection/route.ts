import { NextResponse } from "next/server";
import { DeploymentProvider } from "@/generated/prisma/client";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { prisma } from "@/lib/prisma";

export async function GET(
  request: Request,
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

    const connection = await prisma.deploymentProviderConnection.findUnique({
      where: {
        userId_provider: {
          userId: user.id,
          provider: DeploymentProvider.VERCEL,
        },
      },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        providerAccountName: true,
        connectedAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      connected: Boolean(connection),
      connection,
    });
  } catch (error) {
    console.error("Vercel connection status error:", error);

    return NextResponse.json(
      { error: "Failed to retrieve Vercel connection status" },
      { status: 500 },
    );
  }
}
