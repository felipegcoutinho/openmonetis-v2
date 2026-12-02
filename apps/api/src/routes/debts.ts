import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { ok } from "@openmonetis/shared/api";
import {
  CreateDebtInputSchema,
  DebtAgreementInputSchema,
  DebtBalanceUpdateInputSchema,
  DebtInstallmentParamsSchema,
  DebtInstallmentPaymentInputSchema,
  DebtOutputSchema,
  DebtParamsSchema,
  DebtPaymentInputSchema,
  DebtsOutputSchema,
  UpdateDebtAgreementInstallmentsInputSchema,
  UpdateDebtInputSchema,
} from "@openmonetis/validators/debts";
import type { DebtsService } from "../services/debts.service";
import type { ApiVariables } from "../types/context";
import { errorResponse, validationHook } from "../utils/openapi";

const DebtResponseSchema = z.object({ data: DebtOutputSchema, error: z.null() });
const DebtsResponseSchema = z.object({ data: DebtsOutputSchema, error: z.null() });
const DeleteResponseSchema = z.object({ data: z.object({ id: z.uuid() }), error: z.null() });

const unauthorized = errorResponse("Authentication required");
const debtNotFound = errorResponse("Debt not found");

function debtResponse(description: string) {
  return { description, content: { "application/json": { schema: DebtResponseSchema } } };
}

function jsonBody<T extends z.ZodType>(schema: T) {
  return { body: { required: true, content: { "application/json": { schema } } } };
}

export function createDebtsRoute(service: DebtsService) {
  const route = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });

  route.openapi(
    createRoute({
      method: "get",
      path: "/",
      tags: ["Debts"],
      responses: {
        200: {
          description: "Debts of the authenticated user with their totals",
          content: { "application/json": { schema: DebtsResponseSchema } },
        },
        401: unauthorized,
      },
    }),
    async (context) => context.json(ok(await service.list(context.get("userId"))), 200),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/",
      tags: ["Debts"],
      request: jsonBody(CreateDebtInputSchema),
      responses: {
        201: debtResponse("Created debt"),
        400: errorResponse("Invalid debt"),
        401: unauthorized,
      },
    }),
    async (context) =>
      context.json(ok(await service.create(context.req.valid("json"), context.get("userId"))), 201),
  );

  route.openapi(
    createRoute({
      method: "get",
      path: "/{id}",
      tags: ["Debts"],
      request: { params: DebtParamsSchema },
      responses: {
        200: debtResponse("Debt with its history"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.get(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "patch",
      path: "/{id}",
      tags: ["Debts"],
      request: { params: DebtParamsSchema, ...jsonBody(UpdateDebtInputSchema) },
      responses: {
        200: debtResponse("Updated debt"),
        400: errorResponse("Invalid debt"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.update(
            context.req.valid("param").id,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "delete",
      path: "/{id}",
      tags: ["Debts"],
      request: { params: DebtParamsSchema },
      responses: {
        200: {
          description: "Deleted debt, its history and the account movements of its payments",
          content: { "application/json": { schema: DeleteResponseSchema } },
        },
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.remove(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/balance-updates",
      tags: ["Debts"],
      request: { params: DebtParamsSchema, ...jsonBody(DebtBalanceUpdateInputSchema) },
      responses: {
        201: debtResponse("Balance updated; the difference is recorded on that date"),
        400: errorResponse("Invalid balance update"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.updateBalance(
            context.req.valid("param").id,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        201,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/payments",
      tags: ["Debts"],
      request: { params: DebtParamsSchema, ...jsonBody(DebtPaymentInputSchema) },
      responses: {
        201: debtResponse("Payment recorded with its account movement"),
        400: errorResponse("Invalid payment"),
        401: unauthorized,
        404: errorResponse("Debt or account not found"),
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.pay(
            context.req.valid("param").id,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        201,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/agreement",
      tags: ["Debts"],
      request: { params: DebtParamsSchema, ...jsonBody(DebtAgreementInputSchema) },
      responses: {
        201: debtResponse("Debt renegotiated into installments"),
        400: errorResponse("Invalid agreement"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.renegotiate(
            context.req.valid("param").id,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        201,
      ),
  );

  route.openapi(
    createRoute({
      method: "patch",
      path: "/{id}/agreement/installments",
      tags: ["Debts"],
      request: {
        params: DebtParamsSchema,
        ...jsonBody(UpdateDebtAgreementInstallmentsInputSchema),
      },
      responses: {
        200: debtResponse("Updated unpaid installments of the agreement"),
        400: errorResponse("Invalid installment schedule"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(
          await service.updateAgreementInstallments(
            context.req.valid("param").id,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        200,
      ),
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/agreement/installments/{number}/payment",
      tags: ["Debts"],
      request: {
        params: DebtInstallmentParamsSchema,
        ...jsonBody(DebtInstallmentPaymentInputSchema),
      },
      responses: {
        201: debtResponse("Installment paid with its account movement"),
        400: errorResponse("Invalid installment payment"),
        401: unauthorized,
        404: errorResponse("Debt or account not found"),
      },
    }),
    async (context) => {
      const params = context.req.valid("param");
      return context.json(
        ok(
          await service.payInstallment(
            params.id,
            params.number,
            context.req.valid("json"),
            context.get("userId"),
          ),
        ),
        201,
      );
    },
  );

  route.openapi(
    createRoute({
      method: "post",
      path: "/{id}/undo",
      tags: ["Debts"],
      request: { params: DebtParamsSchema },
      responses: {
        200: debtResponse("Latest change undone, with the account movement it made"),
        400: errorResponse("Nothing to undo"),
        401: unauthorized,
        404: debtNotFound,
      },
    }),
    async (context) =>
      context.json(
        ok(await service.undo(context.req.valid("param").id, context.get("userId"))),
        200,
      ),
  );

  return route;
}
