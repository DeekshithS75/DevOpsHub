
import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { createGitHubInstallState } from "@/lib/github-install-state";

export async function GET(request: NextRequest) {
  const { userId } = await auth();
  const requestedReturnPath = request.nextUrl.searchParams.get("returnTo") ?? "";
  const returnPath = /^\/dashboard\/[^/]+\/integrations\/?$/.test(requestedReturnPath)
    ? requestedReturnPath
    : "/dashboard";

  if (!userId) {
    return NextResponse.json(
      { success: false, message: "Unauthorized" },
      { status: 401 },
    );
  }

  const appSlug = process.env.GITHUB_APP_SLUG;

  if (!appSlug) {
    return NextResponse.json(
      { success: false, message: "GitHub App slug is missing" },
      { status: 500 },
    );
  }

  let state: string;
  try {
    state = createGitHubInstallState(userId, returnPath);
  } catch (error) {
    console.error("GitHub installation state setup failed:", error);
    return NextResponse.json(
      { success: false, message: "Unable to start GitHub installation" },
      { status: 500 },
    );
  }

  const installationUrl = new URL(
    `https://github.com/apps/${appSlug}/installations/new`,
  );

  installationUrl.searchParams.set("state", state);

  const response = NextResponse.json({
    success: true,
    installationUrl: installationUrl.toString(),
  });

  return response;
}

