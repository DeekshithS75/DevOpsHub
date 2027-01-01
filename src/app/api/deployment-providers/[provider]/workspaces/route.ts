import { NextResponse } from "next/server";
import { DeploymentProvider } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { decryptSecret } from "@/lib/encryption";
import { getRenderWorkspaces } from "@/lib/deployments/render";
import {
  isTrustedOrigin,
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

    const { provider } = await params;

    if (provider !== "render") {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace selection is only available for Render",
        },
        { status: 400 },
      );
    }

    const connection = await prisma.deploymentProviderConnection.findUnique({
      where: {
        userId_provider: {
          userId: user.id,
          provider: DeploymentProvider.RENDER,
        },
      },
      select: {
        encryptedCredentials: true,
        workspaceId: true,
      },
    });

    if (!connection) {
      return NextResponse.json(
        {
          success: false,
          message: "Render account is not connected",
        },
        { status: 404 },
      );
    }

    const token = decryptSecret(connection.encryptedCredentials);

    const workspaces = await getRenderWorkspaces(token);

    return NextResponse.json({
      success: true,
      selectedWorkspaceId: connection.workspaceId,
      workspaces,
    });
  } catch (error) {
    return providerErrorResponse(error);
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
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

    const { provider } = await params;

    if (provider !== "render") {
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
      !("workspaceId" in body) ||
      typeof body.workspaceId !== "string" ||
      !body.workspaceId.trim()
    ) {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace ID is required",
        },
        { status: 400 },
      );
    }

    const connection = await prisma.deploymentProviderConnection.findUnique({
      where: {
        userId_provider: {
          userId: user.id,
          provider: DeploymentProvider.RENDER,
        },
      },
      select: {
        id: true,
        encryptedCredentials: true,
      },
    });

    if (!connection) {
      return NextResponse.json(
        {
          success: false,
          message: "Render account is not connected",
        },
        { status: 404 },
      );
    }

    const token = decryptSecret(connection.encryptedCredentials);

    const workspaces = await getRenderWorkspaces(token);

    const workspace = workspaces.find((item) => item.id === body.workspaceId);

    if (!workspace) {
      return NextResponse.json(
        {
          success: false,
          message: "Workspace is not accessible",
        },
        { status: 403 },
      );
    }

    const result = await prisma.deploymentProviderConnection.updateMany({
      where: {
        id: connection.id,
        userId: user.id,
        encryptedCredentials: connection.encryptedCredentials,
      },
      data: {
        workspaceId: workspace.id,
      },
    });

    if (result.count === 0) {
      return NextResponse.json(
        {
          success: false,
          message: "Connection changed. Please retry.",
        },
        { status: 409 },
      );
    }

    return NextResponse.json({
      success: true,
      workspace,
    });
  } catch (error) {
    return providerErrorResponse(error);
  }
}
