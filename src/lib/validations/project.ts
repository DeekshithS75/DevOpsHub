import { z } from "zod";

export const createProjectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Project name is required")
    .max(100, "Project name must be 100 characters or fewer"),
  description: z
    .string()
    .trim()
    .max(500, "Description must be 500 characters or fewer")
    .optional()
    .nullable(),
  organizationId: z
    .string()
    .uuid("Invalid organization ID")
    .optional()
    .nullable(),
});

export const updateProjectSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1, "Project name cannot be empty")
      .max(100, "Project name must be 100 characters or fewer")
      .optional(),
    description: z
      .string()
      .trim()
      .max(500, "Description must be 500 characters or fewer")
      .optional()
      .nullable(),
  })
  .refine(
    (data) => data.name !== undefined || data.description !== undefined,
    { message: "At least one field (name or description) must be provided" },
  );

export const associateRepositorySchema = z.object({
  repositoryId: z.union([
    z.number().int().positive("Invalid repository ID"),
    z.string().regex(/^\d+$/, "Invalid repository ID"),
  ]),
  repositoryFullName: z
    .string()
    .trim()
    .regex(
      /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/,
      "Repository full name must be in owner/repo format",
    ),
  branch: z.string().trim().min(1, "Branch cannot be empty").optional(),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;
export type UpdateProjectInput = z.infer<typeof updateProjectSchema>;
export type AssociateRepositoryInput = z.infer<typeof associateRepositorySchema>;