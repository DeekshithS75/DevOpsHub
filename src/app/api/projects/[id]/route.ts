import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { updateProjectSchema } from "@/lib/validations/project";
import {
  deleteProject,
  getProjectById,
  ProjectServiceError,
  updateProject,
} from "@/services/projects/project.service";

type RouteContext = {
  params: Promise<{ id: string }>;
};

const projectIdSchema = z.string().uuid("Invalid project ID");

export async function GET(_request: NextRequest, context: RouteContext) {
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

    const project = await getProjectById(user.id, parsedId.data);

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

    console.error("Project fetch error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve project",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: NextRequest, context: RouteContext) {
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

    const parsedBody = updateProjectSchema.safeParse(body);

    if (!parsedBody.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsedBody.error.issues[0]?.message ?? "Invalid update payload",
        },
        { status: 400 },
      );
    }

    const project = await updateProject(user.id, parsedId.data, parsedBody.data);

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

    console.error("Project update error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to update project",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: NextRequest, context: RouteContext) {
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

    await deleteProject(user.id, parsedId.data);

    return NextResponse.json({
      success: true,
      message: "Project deleted successfully",
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Project deletion error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to delete project",
      },
      { status: 500 },
    );
  }
}