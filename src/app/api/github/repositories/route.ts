import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { getInstallationAccessToken } from "@/lib/github-app";

export async function GET() {
  try {
    const { userId } = await auth();

    if (!userId) {
      return NextResponse.json(
        { success: false, message: "Unauthorized" },
        { status: 401 },
      );
    }

    const user = await syncAuthenticatedUser();

    if (!user) {
      return NextResponse.json(
        { success: false, message: "User not found" },
        { status: 401 },
      );
    }

    const connection = await prisma.gitHubConnection.findUnique({
      where: {
        userId: user.id,
      },
      select: {
        installationId: true,
        accountLogin: true,
        accountType: true,
      },
    });

    if (!connection) {
      return NextResponse.json(
        {
          success: false,
          message: "GitHub account is not connected",
        },
        { status: 404 },
      );
    }

    const { token } = await getInstallationAccessToken(
      connection.installationId.toString(),
    );

    const repositories = [];
    let page = 1;

    while (true) {
      const response = await fetch(
        `https://api.github.com/installation/repositories?per_page=100&page=${page}`,
        {
          headers: {
            Accept: "application/vnd.github+json",
            Authorization: `Bearer ${token}`,
            "X-GitHub-Api-Version": "2022-11-28",
          },
          cache: "no-store",
        },
      );

      const data = await response.json();

      if (!response.ok) {
        return NextResponse.json(
          {
            success: false,
            message: "Unable to fetch GitHub repositories",
          },
          { status: response.status },
        );
      }

      repositories.push(
        ...data.repositories.map(
          (repo: {
            id: number;
            name: string;
            full_name: string;
            private: boolean;
            html_url: string;
            description: string | null;
            default_branch: string;
            owner: {
              login: string;
              avatar_url: string;
            };
          }) => ({
            id: repo.id,
            name: repo.name,
            fullName: repo.full_name,
            private: repo.private,
            url: repo.html_url,
            description: repo.description,
            defaultBranch: repo.default_branch,
            owner: {
              login: repo.owner.login,
              avatarUrl: repo.owner.avatar_url,
            },
          }),
        ),
      );

      if (data.repositories.length < 100) {
        break;
      }

      page++;
    }

    return NextResponse.json({
      success: true,
      account: {
        login: connection.accountLogin,
        type: connection.accountType,
      },
      totalRepositories: repositories.length,
      repositories,
    });
  } catch (error) {
    console.error("GitHub repository fetch error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve GitHub repositories",
      },
      { status: 500 },
    );
  }
}
