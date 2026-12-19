import { type ApiTokenPermission, canApiTokenPerform } from "./api-tokens";

/** API operations each tool reads from, so a tool never shows more than its token could request. */
export const mcpToolOperations = {
  get_month_overview: ["GET /dashboard/snapshot"],
  search_transactions: ["GET /transactions"],
  list_accounts_and_cards: ["GET /accounts", "GET /cards"],
  get_payments_due: ["GET /bills", "GET /invoices"],
  get_budgets_and_goals: ["GET /budgets", "GET /goals"],
  compare_category_spending: ["GET /reports/category-trends"],
  list_reference_data: ["GET /categories", "GET /people", "GET /tags"],
} as const;

export type McpToolName = keyof typeof mcpToolOperations;

export function canUseMcpTool(permission: ApiTokenPermission, name: McpToolName) {
  return mcpToolOperations[name].every((operation) => {
    const [method, path] = operation.split(" ");
    return canApiTokenPerform(permission, method, path);
  });
}
