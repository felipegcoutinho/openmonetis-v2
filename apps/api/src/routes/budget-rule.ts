import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import {
  BudgetRuleReportOutputSchema,
  BudgetRuleSettingsOutputSchema,
  ClassifyBudgetRuleItemInputSchema,
  ClassifyBudgetRuleItemOutputSchema,
  GetBudgetRuleReportQuerySchema,
  UpdateBudgetRuleSettingsInputSchema,
} from "@openmonetis/validators/budget-rule";
import type { BudgetRuleService } from "../services/budget-rule.service";
import type { ApiVariables } from "../types/context";
import { ErrorResponseSchema as ErrorSchema, validationHook } from "../utils/openapi";

const reportResponseSchema = z.object({
  data: BudgetRuleReportOutputSchema,
  error: z.null(),
});

const settingsResponseSchema = z.object({
  data: BudgetRuleSettingsOutputSchema,
  error: z.null(),
});

const classifyResponseSchema = z.object({
  data: ClassifyBudgetRuleItemOutputSchema,
  error: z.null(),
});

export function createBudgetRuleRoute(service: BudgetRuleService) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Budget Rule"],
      request: { query: GetBudgetRuleReportQuerySchema },
      responses: {
        200: {
          description: "Monthly 50/30/20 rule summary, items, and history",
          content: { "application/json": { schema: reportResponseSchema } },
        },
        400: {
          description: "Invalid query parameters",
          content: { "application/json": { schema: ErrorSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (context) =>
      context.json(
        ok(await service.getReport(context.get("userId"), context.req.valid("query"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/settings",
      tags: ["Budget Rule"],
      responses: {
        200: {
          description: "User 50/30/20 target percentages",
          content: { "application/json": { schema: settingsResponseSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (context) => context.json(ok(await service.getSettings(context.get("userId"))), 200),
  );

  route.openapi(
    createRoute({
      method: "put",
      path: "/settings",
      tags: ["Budget Rule"],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: UpdateBudgetRuleSettingsInputSchema } },
        },
      },
      responses: {
        200: {
          description: "Updated 50/30/20 target percentages",
          content: { "application/json": { schema: settingsResponseSchema } },
        },
        400: {
          description: "Invalid percentages",
          content: { "application/json": { schema: ErrorSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (context) =>
      context.json(
        ok(await service.updateSettings(context.get("userId"), context.req.valid("json"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "patch",
      path: "/classify",
      tags: ["Budget Rule"],
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: ClassifyBudgetRuleItemInputSchema } },
        },
      },
      responses: {
        200: {
          description: "Updated item classification",
          content: { "application/json": { schema: classifyResponseSchema } },
        },
        400: {
          description: "Item cannot be classified",
          content: { "application/json": { schema: ErrorSchema } },
        },
        401: {
          description: "Authentication required",
          content: { "application/json": { schema: ErrorSchema } },
        },
        404: {
          description: "Item not found",
          content: { "application/json": { schema: ErrorSchema } },
        },
      },
    }),
    async (context) =>
      context.json(
        ok(await service.classifyItem(context.get("userId"), context.req.valid("json"))),
        200,
      ),
  );

  return route;
}
