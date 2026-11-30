
import { auth } from "@clerk/nextjs/server";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { syncAuthenticatedUser } from "@/lib/user-sync";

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
        accountLogin: true,
        accountType: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    return NextResponse.json({
      success: true,
      connected: Boolean(connection),
      connection: connection
        ? {
            accountLogin: connection.accountLogin,
            accountType: connection.accountType,
            connectedAt: connection.createdAt,
            updatedAt: connection.updatedAt,
          }
        : null,
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Unable to check GitHub connection" },
      { status: 500 },
    );
  }
}

