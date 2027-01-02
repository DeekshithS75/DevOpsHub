import {
  fetchAccessibleGitHubRepositories,
  GitHubRepositoryError,
} from "@/lib/github-repositories";
import { prisma } from "@/lib/prisma";
import type { Project } from "@/generated/prisma/client";
import {
  canCreateProject,
  canDeleteProject,
  canUpdateProject,
  canViewProjects,
  type OrganizationRole,
} from "@/lib/organization-permissions";
import type {
  CreateProjectInput,
  UpdateProjectInput,
  AssociateRepositoryInput,
} from "@/lib/validations/project";

export type SerializedProject = Omit<Project, "repositoryId"> & {
  repositoryId: string | null;
};

type RolePermissionCheck = (role: OrganizationRole) => boolean;

export class ProjectServiceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "ProjectServiceError";
  }
}

export function serializeProject(project: Project): SerializedProject {
  return {
    ...project,
    repositoryId:
      project.repositoryId !== null ? project.repositoryId.toString() : null,
  };
}

async function requireOrganizationPermission(
  userId: string,
  organizationId: string,
  hasPermission: RolePermissionCheck,
): Promise<OrganizationRole> {
  const membership = await prisma.organizationMember.findUnique({
    where: {
      userId_organizationId: {
        userId,
        organizationId,
      },
    },
    select: {
      role: true,
    },
  });

  if (!membership) {
    throw new ProjectServiceError(
      "You do not have access to this organization",
      403,
    );
  }

  if (!hasPermission(membership.role)) {
    throw new ProjectServiceError(
      "You do not have permission to perform this action",
      403,
    );
  }

  return membership.role;
}

export async function requireProjectAccess(
  userId: string,
  projectId: string,
  hasOrgPermission: RolePermissionCheck,
): Promise<Project> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
  });

  if (!project) {
    throw new ProjectServiceError("Project not found", 404);
  }

  if (project.organizationId) {
    await requireOrganizationPermission(
      userId,
      project.organizationId,
      hasOrgPermission,
    );
  } else if (project.createdById !== userId) {
    throw new ProjectServiceError(
      "You do not have permission to access this project",
      403,
    );
  }

  return project;
}

export async function createProject(userId: string, input: CreateProjectInput) {
  if (input.organizationId) {
    await requireOrganizationPermission(
      userId,
      input.organizationId,
      canCreateProject,
    );
  }

  const project = await prisma.project.create({
    data: {
      name: input.name,
      description: input.description ?? null,
      organizationId: input.organizationId ?? null,
      createdById: userId,
    },
  });

  return serializeProject(project);
}

export async function listProjects(userId: string, organizationId?: string) {
  if (organizationId) {
    await requireOrganizationPermission(
      userId,
      organizationId,
      canViewProjects,
    );

    const projects = await prisma.project.findMany({
      where: { organizationId },
      orderBy: { updatedAt: "desc" },
    });

    return projects.map(serializeProject);
  }

  const projects = await prisma.project.findMany({
    where: {
      OR: [
        { organizationId: null, createdById: userId },
        {
          organization: {
            members: {
              some: { userId },
            },
          },
        },
      ],
    },
    orderBy: { updatedAt: "desc" },
  });

  return projects.map(serializeProject);
}

export async function getProjectById(userId: string, projectId: string) {
  const project = await requireProjectAccess(
    userId,
    projectId,
    canViewProjects,
  );
  return serializeProject(project);
}

export async function updateProject(
  userId: string,
  projectId: string,
  input: UpdateProjectInput,
) {
  await requireProjectAccess(userId, projectId, canUpdateProject);

  const project = await prisma.project.update({
    where: { id: projectId },
    data: {
      ...(input.name !== undefined && { name: input.name }),
      ...(input.description !== undefined && {
        description: input.description,
      }),
    },
  });

  return serializeProject(project);
}

export async function deleteProject(userId: string, projectId: string) {
  await requireProjectAccess(userId, projectId, canDeleteProject);

  await prisma.project.delete({
    where: { id: projectId },
  });
}

export async function associateRepository(
  userId: string,
  projectId: string,
  input: AssociateRepositoryInput,
) {
  await requireProjectAccess(userId, projectId, canUpdateProject);

  let repositories;
  try {
    const result = await fetchAccessibleGitHubRepositories(userId);
    repositories = result.repositories;
  } catch (error) {
    if (error instanceof GitHubRepositoryError) {
      throw new ProjectServiceError(error.message, error.statusCode);
    }
    throw error;
  }

  const targetRepositoryId = BigInt(input.repositoryId);
  const matchedRepository = repositories.find(
    (repo) => BigInt(repo.id) === targetRepositoryId,
  );

  if (!matchedRepository) {
    throw new ProjectServiceError(
      "You do not have access to this GitHub repository",
      403,
    );
  }

  if (
    matchedRepository.fullName.toLowerCase() !==
    input.repositoryFullName.toLowerCase()
  ) {
    throw new ProjectServiceError(
      "Repository ID and full name do not match",
      400,
    );
  }

  const updatedProject = await prisma.project.update({
    where: { id: projectId },
    data: {
      repositoryId: BigInt(matchedRepository.id),
      repositoryFullName: matchedRepository.fullName,
      repositoryUrl: matchedRepository.url,
      defaultBranch: input.branch ?? matchedRepository.defaultBranch,
    },
  });

  return serializeProject(updatedProject);
}