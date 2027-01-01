import { DeploymentProvider } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/encryption";

export interface VercelAccount {
  id: string;
  username: string;
  name: string | null;
  email: string | null;
}

interface VercelUserResponse {
  user: {
    id: string;
    username: string;
    name?: string | null;
    email?: string | null;
  };
}

export class VercelApiError extends Error {
  constructor(public readonly status: number) {
    super("Vercel API request failed");
    this.name = "VercelApiError";
  }
}

export async function validateVercelToken(
  token: string,
): Promise<VercelAccount> {
  const response = await fetch("https://api.vercel.com/v2/user", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });

  if (!response.ok) {
    throw new VercelApiError(response.status);
  }

  const data = (await response.json()) as VercelUserResponse;

  if (
    !data.user ||
    typeof data.user.id !== "string" ||
    typeof data.user.username !== "string"
  ) {
    throw new Error("Invalid Vercel account response");
  }

  return {
    id: data.user.id,
    username: data.user.username,
    name: data.user.name ?? null,
    email: data.user.email ?? null,
  };
}

export async function getVercelAccessToken(userId: string): Promise<string> {
  const connection = await prisma.deploymentProviderConnection.findUnique({
    where: {
      userId_provider: {
        userId,
        provider: DeploymentProvider.VERCEL,
      },
    },
    select: {
      encryptedCredentials: true,
    },
  });

  if (!connection) {
    throw new Error("Vercel account is not connected");
  }

  return decryptSecret(connection.encryptedCredentials);
}
