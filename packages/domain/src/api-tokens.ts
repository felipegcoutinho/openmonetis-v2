export const apiTokenPermissions = ["read", "readWrite"] as const;
export type ApiTokenPermission = (typeof apiTokenPermissions)[number];

export const apiTokenLifetimesInDays = [30, 90, 365] as const;
export type ApiTokenLifetimeInDays = (typeof apiTokenLifetimesInDays)[number];

export const defaultApiTokenPermission: ApiTokenPermission = "read";
export const defaultApiTokenLifetimeInDays: ApiTokenLifetimeInDays = 90;
export const apiTokenNameMaximumLength = 80;
export const apiTokenMaximumActiveCount = 10;
export const apiTokenPrefix = "opma_";
export const apiTokenExpiringSoonDays = 7;

const dayInMilliseconds = 24 * 60 * 60 * 1_000;

const readOperations = [
  "GET /accounts",
  "GET /accounts/{id}",
  "GET /accounts/{id}/cash-flow",
  "POST /accounts/{id}/balance-adjustments/preview",
  "GET /bills",
  "GET /budget-rule",
  "GET /budget-rule/settings",
  "GET /budgets",
  "GET /budgets/{id}",
  "GET /calendar",
  "GET /cards",
  "GET /cards/{id}",
  "GET /cards/{id}/invoice-history",
  "GET /cards/{id}/invoice-period",
  "GET /categories",
  "GET /categories/{id}",
  "GET /dashboard",
  "GET /dashboard/accounts",
  "GET /dashboard/attention",
  "GET /dashboard/category-breakdown",
  "GET /dashboard/expense-distribution",
  "GET /dashboard/payment-status",
  "GET /dashboard/people-expenses",
  "GET /dashboard/snapshot",
  "GET /debts",
  "GET /debts/{id}",
  "GET /goals",
  "GET /goals/{id}",
  "GET /goals/{id}/contributions",
  "GET /invoices",
  "GET /people",
  "GET /people/admin",
  "GET /people/{id}",
  "GET /people/{id}/summary",
  "GET /person-settlements",
  "GET /person-settlements/people/{personId}",
  "GET /recurring-expenses",
  "GET /recurring-expenses/report",
  "GET /recurring-transactions/report",
  "GET /reports/category-trends",
  "GET /reports/commitments",
  "GET /reports/financial-distribution",
  "GET /reports/installments",
  "GET /reports/installments/dashboard",
  "GET /reports/installments/{seriesId}/anticipations/{anticipationId}",
  "POST /reports/installments/payoff-simulations",
  "POST /reports/installments/quote",
  "POST /reports/installments/simulations",
  "GET /tags",
  "GET /tags/report",
  "GET /transactions",
  "GET /transactions/establishments/recent",
  "GET /transactions/export",
  "GET /transactions/imports/template",
  "GET /transactions/installments/preview",
  "GET /transactions/recurrence-end-date",
  "GET /transactions/recurring-rules/{id}/occurrence",
  "GET /transactions/{id}",
  "POST /transactions/imports/matches",
  "POST /transactions/imports/preview",
] as const;

const writeOperations = [
  "POST /accounts",
  "PUT /accounts/{id}",
  "PATCH /accounts/{id}",
  "POST /accounts/{id}/balance-adjustments",
  "POST /accounts/{id}/yields",
  "POST /bills/{period}/payments",
  "PATCH /budget-rule/classify",
  "PUT /budget-rule/settings",
  "POST /budgets",
  "PATCH /budgets/{id}",
  "POST /budgets/copy-previous",
  "POST /budgets/{id}/repeat",
  "POST /cards",
  "PUT /cards/{id}",
  "PATCH /cards/{id}",
  "POST /categories",
  "PUT /categories/{id}",
  "PATCH /categories/{id}",
  "POST /debts",
  "PATCH /debts/{id}",
  "POST /debts/{id}/agreement",
  "PATCH /debts/{id}/agreement/installments",
  "POST /debts/{id}/agreement/installments/{number}/payment",
  "POST /debts/{id}/balance-updates",
  "POST /debts/{id}/payments",
  "POST /goals",
  "PATCH /goals/{id}",
  "POST /goals/{id}/contributions",
  "POST /invoices/{cardId}/{period}/adjustments",
  "PATCH /invoices/{cardId}/{period}/dates",
  "POST /invoices/{cardId}/{period}/payments",
  "POST /person-settlements",
  "PATCH /recurring-expenses/{id}/occurrences/{purchaseDate}",
  "POST /reports/installments/{seriesId}/anticipations",
  "POST /tags",
  "PATCH /tags/{id}",
  "POST /transactions",
  "PATCH /transactions/{id}",
  "POST /transactions/{id}/copy",
  "POST /transactions/{id}/refunds",
  "PATCH /transactions/bulk/budget-bucket",
  "PATCH /transactions/bulk/category",
  "PATCH /transactions/bulk/names",
  "PATCH /transactions/bulk/tags",
  "POST /transactions/imports",
  "PATCH /transactions/recurring-occurrences/settlement",
  "PUT /transactions/recurring-rules/{id}",
  "POST /transactions/recurring-rules/{id}/copy",
  "PATCH /transactions/settlement",
] as const;

export const apiTokenOperations: Record<ApiTokenPermission, readonly string[]> = {
  read: readOperations,
  readWrite: [...readOperations, ...writeOperations],
};

function toOperationPattern(operation: string) {
  return new RegExp(`^${operation.replace(/\{[^}]+\}/g, "[^/]+")}$`);
}

const operationPatterns: Record<ApiTokenPermission, readonly RegExp[]> = {
  read: apiTokenOperations.read.map((operation) => toOperationPattern(operation)),
  readWrite: apiTokenOperations.readWrite.map((operation) => toOperationPattern(operation)),
};

export function canApiTokenPerform(permission: ApiTokenPermission, method: string, path: string) {
  return operationPatterns[permission].some((pattern) => pattern.test(`${method} ${path}`));
}

export function normalizeApiTokenName(value: string) {
  return value.trim().replace(/\s+/g, " ");
}

export function getApiTokenExpiration(createdAt: Date, lifetimeInDays: ApiTokenLifetimeInDays) {
  return new Date(createdAt.getTime() + lifetimeInDays * dayInMilliseconds);
}

export function isApiTokenExpiringSoon(expiresAt: Date, now: Date) {
  return expiresAt.getTime() - now.getTime() <= apiTokenExpiringSoonDays * dayInMilliseconds;
}

export function hasApiTokenFormat(value: string) {
  return new RegExp(`^${apiTokenPrefix}[A-Za-z0-9_-]{43}$`).test(value);
}
