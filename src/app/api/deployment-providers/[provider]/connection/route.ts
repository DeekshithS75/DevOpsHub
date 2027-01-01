import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import {
  parseProvider,
  providerErrorResponse,
} from "@/lib/deployments/provider-response";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ provider: string }>;
};

export async function GET(request: Request, { params }: RouteContext) {
  try {
    const user = await syncAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 },
      );
    }

    const { provider: providerName } = await params;
    const provider = parseProvider(providerName);

    if (!provider) {
      return NextResponse.json(
        {
          success: false,
          message: "Unsupported deployment provider",
        },
        { status: 400 },
      );
    }

    const connection = await prisma.deploymentProviderConnection.findUnique({
      where: {
        userId_provider: {
          userId: user.id,
          provider,
        },
      },
      select: {
        id: true,
        provider: true,
        providerAccountId: true,
        providerAccountName: true,
        workspaceId: true,
        connectedAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      connected: Boolean(connection),
      connection,
    });
  } catch (error) {
    return providerErrorResponse(error);
  }
}
