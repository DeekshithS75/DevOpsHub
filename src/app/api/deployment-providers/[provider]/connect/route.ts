import { NextResponse } from "next/server";
import { DeploymentProvider } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { encryptSecret } from "@/lib/encryption";
import { validateVercelToken } from "@/lib/deployments/vercel";
import {
  validateRenderToken,
  getRenderWorkspaces,
} from "@/lib/deployments/render";
import {
  parseProvider,
  isTrustedOrigin,
  providerErrorResponse,
} from "@/lib/deployments/provider-response";

export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ provider: string }>;
};

export async function POST(request: Request, { params }: RouteContext) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json(
      { success: false, message: "Forbidden origin" },
      { status: 403 },
    );
  }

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

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON" },
        { status: 400 },
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      !("token" in body) ||
      typeof body.token !== "string" ||
      !body.token.trim() ||
      body.token.length > 4096
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Provider token is required",
        },
        { status: 400 },
      );
    }

    const token = body.token.trim();

    let accountId: string;
    let accountName: string;

    let workspaces: Awaited<ReturnType<typeof getRenderWorkspaces>> = [];

    if (provider === DeploymentProvider.VERCEL) {
      const account = await validateVercelToken(token);

      accountId = account.id;
      accountName = account.username;
    } else {
      const account = await validateRenderToken(token);

      accountId = account.id;
      accountName = account.name;

      workspaces = await getRenderWorkspaces(token);
    }

    const encryptedCredentials = encryptSecret(token);

    const connection = await prisma.deploymentProviderConnection.upsert({
      where: {
        userId_provider: {
          userId: user.id,
          provider,
        },
      },
      create: {
        userId: user.id,
        provider,
        encryptedCredentials,
        providerAccountId: accountId,
        providerAccountName: accountName,
      },
      update: {
        encryptedCredentials,
        providerAccountId: accountId,
        providerAccountName: accountName,
        workspaceId: null,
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
      message: `${providerName} account connected successfully`,
      connection,
      ...(provider === DeploymentProvider.RENDER ? { workspaces } : {}),
    });
  } catch (error) {
    return providerErrorResponse(error);
  }
}

export async function DELETE(request: Request, { params }: RouteContext) {
  if (!isTrustedOrigin(request)) {
    return NextResponse.json(
      { success: false, message: "Forbidden origin" },
      { status: 403 },
    );
  }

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

    const result = await prisma.deploymentProviderConnection.deleteMany({
      where: {
        userId: user.id,
        provider,
      },
    });

    return NextResponse.json({
      success: true,
      disconnected: result.count > 0,
      message: result.count
        ? `${providerName} disconnected successfully`
        : `${providerName} was not connected`,
    });
  } catch (error) {
    return providerErrorResponse(error);
  }
}
