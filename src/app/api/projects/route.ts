import { auth } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { syncAuthenticatedUser } from "@/lib/user-sync";
import { createProjectSchema } from "@/lib/validations/project";
import {
  createProject,
  listProjects,
  ProjectServiceError,
} from "@/services/projects/project.service";

const organizationIdQuerySchema = z.string().uuid("Invalid organization ID");

export async function POST(request: NextRequest) {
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

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, message: "Invalid JSON request body" },
        { status: 400 },
      );
    }

    const parsed = createProjectSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          success: false,
          message:
            parsed.error.issues[0]?.message ?? "Invalid project payload",
        },
        { status: 400 },
      );
    }

    const project = await createProject(user.id, parsed.data);

    return NextResponse.json(
      {
        success: true,
        project,
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Project creation error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to create project",
      },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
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

    const rawOrganizationId =
      request.nextUrl.searchParams.get("organizationId");
    let organizationId: string | undefined;

    if (rawOrganizationId !== null) {
      const parsedOrgId =
        organizationIdQuerySchema.safeParse(rawOrganizationId);

      if (!parsedOrgId.success) {
        return NextResponse.json(
          {
            success: false,
            message:
              parsedOrgId.error.issues[0]?.message ??
              "Invalid organization ID",
          },
          { status: 400 },
        );
      }

      organizationId = parsedOrgId.data;
    }

    const projects = await listProjects(user.id, organizationId);

    return NextResponse.json({
      success: true,
      projects,
    });
  } catch (error) {
    if (error instanceof ProjectServiceError) {
      return NextResponse.json(
        { success: false, message: error.message },
        { status: error.statusCode },
      );
    }

    console.error("Project list error:", error);

    return NextResponse.json(
      {
        success: false,
        message: "Unable to retrieve projects",
      },
      { status: 500 },
    );
  }
}