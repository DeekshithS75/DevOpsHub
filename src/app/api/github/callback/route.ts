import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { createGitHubAppJwt } from "@/lib/github-app";
import { verifyGitHubInstallState } from "@/lib/github-install-state";

function getPublicOrigin(request: NextRequest) {
  if (process.env.NODE_ENV !== "production") {
    return request.nextUrl.origin;
  }

  const forwardedHost = request.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const forwardedProto = request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim();

  if (forwardedHost) {
    const protocol = forwardedProto === "http" ? "http" : "https";
    return `${protocol}://${forwardedHost}`;
  }

  const configuredOrigin = process.env.APP_URL;
  if (configuredOrigin) {
    try {
      return new URL(configuredOrigin).origin;
    } catch {
      console.error("APP_URL is invalid; using the request origin for GitHub callback redirect.");
    }
  }

  return request.nextUrl.origin;
}

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  const publicOrigin = getPublicOrigin(request);

  const returnedState = request.nextUrl.searchParams.get("state");
  const installState = returnedState ? verifyGitHubInstallState(returnedState) : null;
  const returnPath = installState?.returnPath ?? "/dashboard";

  const installationId = request.nextUrl.searchParams.get("installation_id");

  const setupAction = request.nextUrl.searchParams.get("setup_action");

  const redirectToIntegrations = (result: "connected" | "error", message?: string) => {
    const safeReturnPath =
      returnPath && /^\/dashboard\/[^/]+\/integrations\/?$/.test(returnPath)
        ? returnPath
        : "/dashboard";
    const redirectUrl = new URL(safeReturnPath, publicOrigin);
    redirectUrl.searchParams.set("github", result);
    if (message) redirectUrl.searchParams.set("message", message);

    const response = NextResponse.redirect(redirectUrl);
    return response;
  };

  if (!userId) {
    const signInUrl = new URL("/sign-in", publicOrigin);
    signInUrl.searchParams.set("redirect_url", returnPath);
    return NextResponse.redirect(signInUrl);
  }

  if (!installState || installState.userId !== userId) {
    console.warn("GitHub installation state validation failed", {
      hasReturnedState: Boolean(returnedState),
      stateIsValid: Boolean(installState),
      userMatches: Boolean(installState && installState.userId === userId),
    });
    return redirectToIntegrations("error", "invalid_state");
  }

  if (
    !installationId ||
    !/^\d+$/.test(installationId) ||
    !["install", "update"].includes(setupAction ?? "")
  ) {
    return redirectToIntegrations("error", "invalid_installation");
  }

  try {
    const appJwt = await createGitHubAppJwt();

    const githubResponse = await fetch(
      `https://api.github.com/app/installations/${installationId}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${appJwt}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      },
    );

    const installation = await githubResponse.json();

    if (!githubResponse.ok) {
      return redirectToIntegrations("error", "verification_failed");
    }

    if (
      !installation.account?.id ||
      !installation.account?.login ||
      !installation.account?.type
    ) {
      return redirectToIntegrations("error", "invalid_account");
    }

    const user = await syncAuthenticatedUser();

    if (!user) {
      return redirectToIntegrations("error", "user_sync_failed");
    }

    await prisma.gitHubConnection.upsert({
      where: {
        userId: user.id,
      },
      update: {
        installationId: BigInt(String(installation.id)),
        accountId: BigInt(String(installation.account.id)),
        accountLogin: installation.account.login,
        accountType: installation.account.type,
      },
      create: {
        userId: user.id,
        installationId: BigInt(String(installation.id)),
        accountId: BigInt(String(installation.account.id)),
        accountLogin: installation.account.login,
        accountType: installation.account.type,
      },
    });

    return redirectToIntegrations("connected");
  } catch (error) {
    console.error("GitHub installation callback error:", error);

    return redirectToIntegrations("error", "connection_failed");
  }
}
