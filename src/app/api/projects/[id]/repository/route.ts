import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { associateRepositorySchema } from "@/lib/validations/project";
import {
  associateRepository,
  ProjectServiceError,
} from "@/services/projects/project.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const projectIdSchema = z.string().uuid("Invalid project ID");

export async function POST(request: NextRequest, context: RouteContext) {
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

    const { id } = await context.params;
    const parsedId = projectIdSchema.safeParse(id);

    if (!parsedId.success) {
      return NextResponse.json(
        {
          success: false,
          message: parsedId.error.issues[0]?.message ?? "Invalid project ID",
        },
        { status: 400 },
      );
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 },
      );
    }

    const parsedBody = associateRepositorySchema.safeParse(body);

    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsedBody.error.issues[0]?.message ??
            "Invalid repository payload",
        },
        { status: 400 },
      );
    }

    const project = await associateRepository(
      user.id,
      parsedId.data,
      parsedBody.data,
    );

    return NextResponse.json({
      success: true,
      project,
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Repository association error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to associate repository",
      },
      { status: 500 },
    );
  }
}