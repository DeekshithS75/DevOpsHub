import { DeploymentProvider } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/encryption";

export interface RenderAccount {
  id: string;
  name: string;
  email: string;
}

export interface RenderWorkspace {
  id: string;
  name: string;
  type: "user" | "team";
}

interface RenderWorkspaceItem {
  owner: RenderWorkspace;
  cursor?: string;
}

export class RenderApiError extends Error {
  constructor(public readonly status: number) {
    super("Render API request failed");
    this.name = "RenderApiError";
  }
}

async function renderRequest<T>(path: string, token: string): Promise<T> {
  const response = await fetch(`https://api.render.com/v1${path}`, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new RenderApiError(response.status);
  }

  return (await response.json()) as T;
}

export async function validateRenderToken(
  token: string,
): Promise<RenderAccount> {
  const account = await renderRequest<RenderAccount>("/users", token);

  if (
    !account ||
    typeof account.id !== "string" ||
    typeof account.name !== "string" ||
    typeof account.email !== "string"
  ) {
    throw new Error("Invalid Render account response");
  }

  return {
    id: account.id,
    name: account.name,
    email: account.email,
  };
}

export async function getRenderWorkspaces(
  token: string,
): Promise<RenderWorkspace[]> {
  const workspaces: RenderWorkspace[] = [];
  const seenCursors = new Set<string>();

  let cursor: string | undefined;

  do {
    const query = new URLSearchParams({
      limit: "100",
    });

    if (cursor) {
      query.set("cursor", cursor);
    }

    const page = await renderRequest<RenderWorkspaceItem[]>(
      `/owners?${query.toString()}`,
      token,
    );

    if (!Array.isArray(page)) {
      throw new Error("Invalid Render workspace response");
    }

    for (const item of page) {
      if (
        !item?.owner ||
        typeof item.owner.id !== "string" ||
        typeof item.owner.name !== "string" ||
        !["user", "team"].includes(item.owner.type)
      ) {
        throw new Error("Invalid Render workspace response");
      }

      workspaces.push({
        id: item.owner.id,
        name: item.owner.name,
        type: item.owner.type,
      });
    }

    cursor = page.at(-1)?.cursor;

    if (cursor && seenCursors.has(cursor)) {
      throw new Error("Repeated Render pagination cursor");
    }

    if (cursor) {
      seenCursors.add(cursor);
    }
  } while (cursor);

  return workspaces;
}

export async function getRenderAccessToken(userId: string): Promise<string> {
  const connection = await prisma.deploymentProviderConnection.findUnique({
    where: {
      userId_provider: {
        userId,
        provider: DeploymentProvider.RENDER,
      },
    },
    select: {
      encryptedCredentials: true,
    },
  });

  if (!connection) {
    throw new Error("Render account is not connected");
  }

  return decryptSecret(connection.encryptedCredentials);
}
