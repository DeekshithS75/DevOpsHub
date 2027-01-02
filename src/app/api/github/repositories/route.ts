import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import {
  fetchAccessibleGitHubRepositories,
  GitHubRepositoryError,
} from "@/lib/github-repositories";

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

    const result = await fetchAccessibleGitHubRepositories(user.id);

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof GitHubRepositoryError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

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