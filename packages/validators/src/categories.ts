import { z } from "@hono/zod-openapi";
import { categoryTypes } from "@openmonetis/domain/categories";

export const CreateCategoryInputSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    type: z.enum(categoryTypes),
    icon: z.string().trim().min(1).max(100).nullable().optional(),
    parentId: z.uuid().nullable().optional(),
  })
  .openapi("CreateCategoryInput");

export const ReplaceCategoryInputSchema = CreateCategoryInputSchema.openapi("ReplaceCategoryInput");
export const UpdateCategoryInputSchema = CreateCategoryInputSchema.partial()
  .refine(
    (input) => Object.values(input).some((value) => value !== undefined),
    "Provide at least one field to update",
  )
  .openapi("UpdateCategoryInput");
export const CategoryParamsSchema = z
  .object({ id: z.uuid().openapi({ param: { name: "id", in: "path" } }) })
  .openapi("CategoryParams");
export const CategoryOutputSchema = z
  .object({
    id: z.uuid(),
    name: z.string(),
    type: z.enum(categoryTypes),
    icon: z.string().nullable(),
    isSystem: z.boolean(),
    parentId: z.uuid().nullable().optional(),
    parentName: z.string().nullable().optional(),
    createdAt: z.iso.datetime(),
    updatedAt: z.iso.datetime(),
  })
  .openapi("CategoryOutput");

export type CreateCategoryInput = z.infer<typeof CreateCategoryInputSchema>;
export type ReplaceCategoryInput = z.infer<typeof ReplaceCategoryInputSchema>;
export type UpdateCategoryInput = z.infer<typeof UpdateCategoryInputSchema>;
export type CategoryOutput = z.infer<typeof CategoryOutputSchema>;
