import { OpenAPIHono, z } from "@hono/zod-openapi";
import { aiDiagnosisTransactionsLimit } from "@openmonetis/domain/ai-data-sharing";
import { addMonthsToPeriod } from "@openmonetis/domain/transactions";
import { ok } from "@openmonetis/shared/api";
import { ListTransactionsQuerySchema } from "@openmonetis/validators/transactions";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { auth, authConfiguration, createMobileSession } from "./auth";
import { createRequireAuth } from "./middlewares/auth";
import { createRequireDeviceToken } from "./middlewares/device-auth";
import { errorHandler, notFoundHandler } from "./middlewares/errors";
import { createRequireMcpToken } from "./middlewares/mcp-auth";
import { createMcpOAuthGuard } from "./middlewares/mcp-oauth";
import {
  createMutationRateLimit,
  privateCache,
  resolveMutationRateLimitConfig,
  securityHeaders,
} from "./middlewares/security";
import { accountsRepository, findAccountByIdForUser } from "./repositories/accounts.repository";
import { aiChatsRepository } from "./repositories/ai-chats.repository";
import { aiDataSharingRepository } from "./repositories/ai-data-sharing.repository";
import { aiDiagnosesRepository } from "./repositories/ai-diagnoses.repository";
import { aiProvidersRepository } from "./repositories/ai-providers.repository";
import { aiToolsRepository } from "./repositories/ai-tools.repository";
import { apiTokensRepository } from "./repositories/api-tokens.repository";
import { attachmentsRepository } from "./repositories/attachments.repository";
import { billsRepository } from "./repositories/bills.repository";
import { budgetRuleRepository } from "./repositories/budget-rule.repository";
import { budgetsRepository } from "./repositories/budgets.repository";
import { cardsRepository, findCardByIdForUser } from "./repositories/cards.repository";
import {
  categoriesRepository,
  findCategoryByIdForUser,
  findSystemCategoryByNameForUser,
  listCategoriesByIdsForUser,
  listCategoryFamilyIdsForUser,
} from "./repositories/categories.repository";
import { categoryTrendsRepository } from "./repositories/category-trends.repository";
import { commitmentsRepository } from "./repositories/commitments.repository";
import { dashboardRepository } from "./repositories/dashboard.repository";
import {
  debtsRepository,
  listDebtAgreementInstallmentsForUser,
} from "./repositories/debts.repository";
import { deviceTokensRepository } from "./repositories/device-tokens.repository";
import { dueDateRulesRepository } from "./repositories/due-date-rules.repository";
import { establishmentsRepository } from "./repositories/establishments.repository";
import { externalExpensesRepository } from "./repositories/external-expenses.repository";
import { financialDistributionRepository } from "./repositories/financial-distribution.repository";
import { goalsRepository } from "./repositories/goals.repository";
import { idempotencyRepository } from "./repositories/idempotency.repository";
import { inboxRepository } from "./repositories/inbox.repository";
import { inboxRulesRepository } from "./repositories/inbox-rules.repository";
import { installmentsRepository } from "./repositories/installments.repository";
import { invoicesRepository } from "./repositories/invoices.repository";
import { mcpConnectionsRepository } from "./repositories/mcp-connections.repository";
import { mobilePairingRepository } from "./repositories/mobile-pairing.repository";
import { notesRepository } from "./repositories/notes.repository";
import { notificationsRepository } from "./repositories/notifications.repository";
import {
  findAdminPersonByUserId,
  findPersonByIdForUser,
  listPeopleByIdsForUser,
  peopleRepository,
} from "./repositories/people.repository";
import { personConnectionsRepository } from "./repositories/person-connections.repository";
import {
  personReportSchedulesRepository,
  personReportsRepository,
  runPersonReportScheduleExclusively,
} from "./repositories/person-reports.repository";
import { personSettlementsRepository } from "./repositories/person-settlements.repository";
import { preferencesRepository } from "./repositories/preferences.repository";
import { recurringExpensesRepository } from "./repositories/recurring-expenses.repository";
import {
  recurringTransactionsRepository,
  transitionRecurringRuleForUser,
} from "./repositories/recurring-transactions.repository";
import { applicationVersion, releasesRepository } from "./repositories/releases.repository";
import { settingsRepository } from "./repositories/settings.repository";
import { listTagsByIdsForUser, tagsRepository } from "./repositories/tags.repository";
import * as transactionsRepository from "./repositories/transactions.repository";
import { createAccountsRoute } from "./routes/accounts";
import { createAiChatsRoute } from "./routes/ai-chats";
import { createAiDataSharingRoute } from "./routes/ai-data-sharing";
import { createAiDiagnosesRoute } from "./routes/ai-diagnoses";
import { createAiProvidersRoute } from "./routes/ai-providers";
import { createAiToolsRoute } from "./routes/ai-tools";
import { createApiTokensRoute } from "./routes/api-tokens";
import { createAttachmentsRoute } from "./routes/attachments";
import { createAuthConfigRoute } from "./routes/auth-config";
import { createBillsRoute } from "./routes/bills";
import { createBudgetRuleRoute } from "./routes/budget-rule";
import { createBudgetsRoute } from "./routes/budgets";
import { createCalendarRoute } from "./routes/calendar";
import { createCardsRoute } from "./routes/cards";
import { createCategoriesRoute } from "./routes/categories";
import { createCategoryTrendsRoute } from "./routes/category-trends";
import { createCommitmentsRoute } from "./routes/commitments";
import { createDashboardRoute } from "./routes/dashboard";
import { createDebtsRoute } from "./routes/debts";
import { createCompanionDeviceRoute, createDeviceTokensRoute } from "./routes/device-tokens";
import { createDueDateRulesRoute } from "./routes/due-date-rules";
import { createEstablishmentsRoute } from "./routes/establishments";
import { createExternalExpensesRoute } from "./routes/external-expenses";
import { createFinancialDistributionRoute } from "./routes/financial-distribution";
import { createGoalsRoute } from "./routes/goals";
import { createCompanionInboxRoute, createInboxRoute } from "./routes/inbox";
import { createInboxRulesRoute } from "./routes/inbox-rules";
import { createInstallmentsRoute } from "./routes/installments";
import { createInvoicesRoute } from "./routes/invoices";
import { createMcpRoute } from "./routes/mcp";
import { createMcpConnectionsRoute } from "./routes/mcp-connections";
import { createMcpOAuthMetadataRoute } from "./routes/mcp-oauth-metadata";
import { createMobileAuthRoute, createMobilePairingRoute } from "./routes/mobile-pairing";
import { createNotesRoute } from "./routes/notes";
import { createNotificationsRoute } from "./routes/notifications";
import { createPeopleRoute } from "./routes/people";
import { createPersonConnectionsRoute } from "./routes/person-connections";
import { createPersonReportsRoute } from "./routes/person-reports";
import { createPersonSettlementsRoute } from "./routes/person-settlements";
import { createPreferencesRoute } from "./routes/preferences";
import { createRecurringExpensesRoute } from "./routes/recurring-expenses";
import { createRecurringTransactionsRoute } from "./routes/recurring-transactions";
import { createReleasesRoute } from "./routes/releases";
import { createSettingsRoute } from "./routes/settings";
import { createTagsRoute } from "./routes/tags";
import { createTransactionsRoute } from "./routes/transactions";
import { createAccountsService } from "./services/accounts.service";
import { createAiChatsService } from "./services/ai-chats.service";
import { createAiContextService } from "./services/ai-context.service";
import { createAiDataSharingService } from "./services/ai-data-sharing.service";
import { createAiDiagnosesService } from "./services/ai-diagnoses.service";
import { createAiProvidersService } from "./services/ai-providers.service";
import { createAiToolsService } from "./services/ai-tools.service";
import { createApiTokensService } from "./services/api-tokens.service";
import { createAttachmentsService } from "./services/attachments.service";
import { createAuthConfigService } from "./services/auth-config.service";
import { createBillsService } from "./services/bills.service";
import { createBudgetRuleService } from "./services/budget-rule.service";
import { createBudgetsService } from "./services/budgets.service";
import { createCalendarService } from "./services/calendar.service";
import { createCardsService } from "./services/cards.service";
import { createCategoriesService } from "./services/categories.service";
import { createCategoryTrendsService } from "./services/category-trends.service";
import { createCommitmentsService } from "./services/commitments.service";
import { createDashboardService } from "./services/dashboard.service";
import { createDebtsService } from "./services/debts.service";
import { createDeviceTokensService } from "./services/device-tokens.service";
import {
  createDueDateRulesService,
  type DueDatePreviewCandidate,
} from "./services/due-date-rules.service";
import { createEstablishmentsService } from "./services/establishments.service";
import {
  createExternalExpensesService,
  findFirstRecurringExternalExpensePeriod,
  synchronizeRecurringExternalExpenses,
} from "./services/external-expenses.service";
import { createFinancialDistributionService } from "./services/financial-distribution.service";
import { createGoalsService } from "./services/goals.service";
import { createIdempotencyService } from "./services/idempotency.service";
import { createInboxService } from "./services/inbox.service";
import { createInboxRulesService } from "./services/inbox-rules.service";
import { createInstallmentsService } from "./services/installments.service";
import { createInvoicesService } from "./services/invoices.service";
import { createMcpService } from "./services/mcp.service";
import { createMcpConnectionsService } from "./services/mcp-connections.service";
import { createMobilePairingService } from "./services/mobile-pairing.service";
import { createNotesService } from "./services/notes.service";
import { createNotificationsService } from "./services/notifications.service";
import { createPeopleService } from "./services/people.service";
import { createPersonConnectionsService } from "./services/person-connections.service";
import { createPersonReportsService } from "./services/person-reports.service";
import { createPersonSettlementsService } from "./services/person-settlements.service";
import { createPreferencesService } from "./services/preferences.service";
import { createRecurringExpensesService } from "./services/recurring-expenses.service";
import { createRecurringTransactionsService } from "./services/recurring-transactions.service";
import { createReleasesService } from "./services/releases.service";
import { createSettingsService } from "./services/settings.service";
import { createTagsService } from "./services/tags.service";
import { createTransactionsService } from "./services/transactions.service";
import type { ApiVariables } from "./types/context";
import { aiServiceGateway } from "./utils/ai-service";
import { readDeviceTokenSecret } from "./utils/device-token-secret";
import { createEmailAssetReader, readEmailAssetsDirectory } from "./utils/email-assets";
import { assertProductionSecret, getRequiredProductionEnv, parseCsvEnv } from "./utils/env";
import { logoDevGateway } from "./utils/logo-dev";
import { createMcpTokenDigest, readMcpOAuthConfiguration } from "./utils/mcp-oauth";
import { documentApiTokenSecurity, validationHook } from "./utils/openapi";
import { createResendEmailSender, readEmailEnvironment } from "./utils/resend";
import { attachmentStorage } from "./utils/storage";

const app = new OpenAPIHono<{ Variables: ApiVariables }>({ defaultHook: validationHook });
app.openAPIRegistry.registerComponent("securitySchemes", "deviceBearer", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "OpenMonetis device token",
  description: "Revocable credential created by an authenticated OpenMonetis web session.",
});
app.openAPIRegistry.registerComponent("securitySchemes", "sessionBearer", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "Better Auth signed session token",
  description: "Revocable Better Auth session token for native mobile clients.",
});
app.openAPIRegistry.registerComponent("securitySchemes", "apiTokenBearer", {
  type: "http",
  scheme: "bearer",
  bearerFormat: "OpenMonetis API token",
  description:
    "Personal, revocable token for scripts and automations. Only the operations that list this scheme accept it.",
});
app.openAPIRegistry.registerComponent("securitySchemes", "sessionCookie", {
  type: "apiKey",
  in: "cookie",
  name: "better-auth.session_token",
  description: "Better Auth session cookie used by local HTTP development.",
});
app.openAPIRegistry.registerComponent("securitySchemes", "secureSessionCookie", {
  type: "apiKey",
  in: "cookie",
  name: "__Secure-better-auth.session_token",
  description: "Better Auth session cookie used by HTTPS deployments.",
});
const accountsService = createAccountsService(accountsRepository);
const accountsRoute = createAccountsRoute(accountsService);
const cardsService = createCardsService(cardsRepository, undefined, dueDateRulesRepository);
const cardsRoute = createCardsRoute(cardsService);
const budgetsService = createBudgetsService(budgetsRepository, categoriesRepository);
const budgetsRoute = createBudgetsRoute(budgetsService);
const budgetRuleService = createBudgetRuleService(budgetRuleRepository);
const budgetRuleRoute = createBudgetRuleRoute(budgetRuleService);
const goalsService = createGoalsService(goalsRepository, accountsService);
const goalsRoute = createGoalsRoute(goalsService);
const debtsService = createDebtsService(debtsRepository);
const debtsRoute = createDebtsRoute(debtsService);
const billsService = createBillsService(
  billsRepository,
  undefined,
  dueDateRulesRepository,
  debtsService,
);
const billsRoute = createBillsRoute(billsService);
const categoriesService = createCategoriesService(categoriesRepository);
const categoriesRoute = createCategoriesRoute(categoriesService);
const categoryTrendsService = createCategoryTrendsService(categoryTrendsRepository);
const categoryTrendsRoute = createCategoryTrendsRoute(categoryTrendsService);
const installmentsRoute = createInstallmentsRoute(
  createInstallmentsService(installmentsRepository, undefined, undefined, cardsService),
);
const invoicesService = createInvoicesService(
  invoicesRepository,
  undefined,
  dueDateRulesRepository,
  cardsService,
);
const invoicesRoute = createInvoicesRoute(invoicesService);
const attachmentsService = createAttachmentsService(attachmentsRepository, attachmentStorage);
const notesService = createNotesService(notesRepository, attachmentsService);
const notesRoute = createNotesRoute(notesService);
const attachmentsRoute = createAttachmentsRoute(attachmentsService);
const transactionsService = createTransactionsService(
  {
    ...transactionsRepository,
    dueDateRules: dueDateRulesRepository,
    transitionRecurringRuleForUser,
    findAccountByIdForUser,
    findAdminPersonByUserId,
    findCardByIdForUser,
    findCategoryByIdForUser,
    findPersonByIdForUser,
    findSystemCategoryByNameForUser,
    getAccountBalanceSnapshotForUser: accountsService.getBalanceSnapshot,
    getCardUsedLimitForUser: cardsService.getUsedLimit,
    listCategoriesByIdsForUser,
    listCategoryFamilyIdsForUser,
    listTagsByIdsForUser,
    listPeopleByIdsForUser,
  },
  attachmentsService,
  {
    findFirstPeriod: (ownerUserId) =>
      findFirstRecurringExternalExpensePeriod(externalExpensesRepository, ownerUserId),
    synchronize: (ownerUserId, period) =>
      synchronizeRecurringExternalExpenses(externalExpensesRepository, { ownerUserId, period }),
  },
  {
    listPending: (userId, options) =>
      listDebtAgreementInstallmentsForUser(userId, { ...options, pendingOnly: true }),
  },
);
const idempotencyService = createIdempotencyService(idempotencyRepository);
const transactionsRoute = createTransactionsRoute(transactionsService, {
  idempotency: idempotencyService,
});
const tagsService = createTagsService(tagsRepository, async (userId, period) => {
  const query = ListTransactionsQuerySchema.parse({ period, pageSize: 100 });
  return (await transactionsService.listTransactions(userId, query, false)).items;
});
const tagsRoute = createTagsRoute(tagsService);
const peopleService = createPeopleService(peopleRepository, {
  list: transactionsService.listTransactions,
});
const peopleRoute = createPeopleRoute(peopleService);
const personConnectionSecret =
  assertProductionSecret("PERSON_CONNECTION_SECRET", [
    "development-person-connection-secret-change-me",
  ]) ?? "development-person-connection-secret-change-me";
const personConnectionsService = createPersonConnectionsService(personConnectionsRepository, {
  secret: personConnectionSecret,
  synchronizeRecurringExternalExpenses: (ownerUserId, period) =>
    synchronizeRecurringExternalExpenses(externalExpensesRepository, { ownerUserId, period }),
});
const personConnectionsRoute = createPersonConnectionsRoute(personConnectionsService);
const personSettlementsService = createPersonSettlementsService(personSettlementsRepository);
const personSettlementsRoute = createPersonSettlementsRoute(personSettlementsService);
const personReportsService = createPersonReportsService({
  findPerson: (personId, userId) => peopleRepository.findByIdForUser(personId, userId),
  findAccountOwner: (userId) => peopleRepository.findAdminByUserId(userId),
  listPersonTransactions: async (userId, query) =>
    (await transactionsService.listTransactions(userId, query, false)).items,
  listPersonSettlements: async (personId, userId, period) =>
    (await personSettlementsService.getSnapshot(personId, userId, period)).settlements,
  listCardDueDates: async (userId, period) =>
    (await invoicesService.get(period, userId)).items.flatMap((invoice) =>
      invoice.dueDate ? [{ cardId: invoice.cardId, dueDate: invoice.dueDate }] : [],
    ),
  deliveries: personReportsRepository,
  schedules: personReportSchedulesRepository,
  emailSender: createResendEmailSender(readEmailEnvironment()),
  emailAssets: createEmailAssetReader(readEmailAssetsDirectory()),
});
const personReportsRoute = createPersonReportsRoute(personReportsService);
const externalExpensesService = createExternalExpensesService(externalExpensesRepository, {
  transactionCreator: transactionsService,
  buildEstablishmentLogoUrl: logoDevGateway.buildLogoUrl,
});
const externalExpensesRoute = createExternalExpensesRoute(externalExpensesService);
const recurringTransactionsRoute = createRecurringTransactionsRoute(
  createRecurringTransactionsService(recurringTransactionsRepository),
);
const recurringExpensesRoute = createRecurringExpensesRoute(
  createRecurringExpensesService(recurringExpensesRepository, undefined, {
    findFirstPeriod: (ownerUserId) =>
      findFirstRecurringExternalExpensePeriod(externalExpensesRepository, ownerUserId),
    synchronize: (ownerUserId, period) =>
      synchronizeRecurringExternalExpenses(externalExpensesRepository, { ownerUserId, period }),
  }),
);
const releasesRoute = createReleasesRoute(createReleasesService(releasesRepository));
const establishmentsRoute = createEstablishmentsRoute(
  createEstablishmentsService(establishmentsRepository, logoDevGateway),
);

const settingsRoute = createSettingsRoute(
  createSettingsService(settingsRepository, attachmentStorage),
);
const dueDateRulesService = createDueDateRulesService(
  dueDateRulesRepository,
  async (userId, from, through) => {
    const candidates: DueDatePreviewCandidate[] = [];
    for (
      let period = from.slice(0, 7);
      period <= through.slice(0, 7);
      period = addMonthsToPeriod(period, 1)
    ) {
      const [bills, invoices] = await Promise.all([
        billsService.get(period, userId, true),
        invoicesService.get(period, userId),
      ]);
      for (const bill of bills.items)
        if (!bill.isSettled)
          candidates.push({
            id: bill.id,
            name: bill.name,
            target: "payable",
            type: "expense",
            paymentMethod: bill.paymentMethod,
            dueDate: bill.originalDueDate ?? bill.dueDate,
            currentDueDate: bill.dueDate,
            transactionId: bill.recordId,
            seriesId: bill.recurringSeriesId,
            excluded: bill.dueDateRuleExcluded,
          });
      for (const invoice of invoices.items)
        if (invoice.dueDateExceptionEditable)
          candidates.push({
            id: `${invoice.cardId}:${period}`,
            name: invoice.cardName,
            target: "invoice",
            cardId: invoice.cardId,
            dueDate: invoice.originalDueDate ?? invoice.dueDate,
            currentDueDate: invoice.dueDate,
            excluded: invoice.dueDateRuleExcluded,
          });
    }
    return candidates;
  },
);
const dueDateRulesRoute = createDueDateRulesRoute(dueDateRulesService);
const calendarRoute = createCalendarRoute(
  createCalendarService({
    bills: billsService,
    invoices: invoicesService,
    notes: notesService,
    dueDateRules: dueDateRulesService,
  }),
);
const preferencesService = createPreferencesService(preferencesRepository);
const preferencesRoute = createPreferencesRoute(preferencesService);
const deviceTokenSecret = readDeviceTokenSecret();
const deviceTokensService = createDeviceTokensService(deviceTokensRepository, {
  secret: deviceTokenSecret,
});
const deviceTokensRoute = createDeviceTokensRoute(deviceTokensService);
const apiTokensService = createApiTokensService(apiTokensRepository, { secret: deviceTokenSecret });
const apiTokensRoute = createApiTokensRoute(apiTokensService);
const mcpOAuthConfiguration = readMcpOAuthConfiguration();
const mcpConnectionsService = createMcpConnectionsService(mcpConnectionsRepository, {
  enabled: mcpOAuthConfiguration.enabled,
  resource: mcpOAuthConfiguration.resource,
  digest: createMcpTokenDigest(deviceTokenSecret),
});
const mcpConnectionsRoute = createMcpConnectionsRoute(mcpConnectionsService);
const companionDeviceRoute = createCompanionDeviceRoute();
const mobilePairingService = createMobilePairingService(
  mobilePairingRepository,
  { createMobileSession },
  { secret: deviceTokenSecret },
);
const mobilePairingRoute = createMobilePairingRoute(mobilePairingService);
const mobileAuthRoute = createMobileAuthRoute(mobilePairingService);
const inboxService = createInboxService(inboxRepository, {
  transactionCreator: transactionsService,
  rulesRepository: inboxRulesRepository,
});
const inboxRoute = createInboxRoute(inboxService, { idempotency: idempotencyService });
const dashboardService = createDashboardService(
  dashboardRepository,
  accountsService,
  {
    bills: billsService,
    budgets: budgetsService,
    inbox: inboxService,
    invoices: invoicesService,
    notes: notesService,
    preferences: preferencesService,
  },
  cardsService,
);
const dashboardRoute = createDashboardRoute(dashboardService);
const aiProvidersService = createAiProvidersService(aiProvidersRepository, aiServiceGateway);
const aiProvidersRoute = createAiProvidersRoute(aiProvidersService);
const aiToolsRoute = createAiToolsRoute(createAiToolsService(aiToolsRepository, aiServiceGateway));
const aiTransactionsPageSize = 100;
const aiContextService = createAiContextService({
  snapshots: dashboardService,
  details: {
    // Reads pages until the AI limit, so a busy month is not cut at the first page.
    async listTransactions(userId, period) {
      const items: Awaited<ReturnType<typeof transactionsService.listTransactions>>["items"] = [];
      for (let page = 1; items.length < aiDiagnosisTransactionsLimit; page += 1) {
        const result = await transactionsService.listTransactions(
          userId,
          {
            period,
            personIds: [],
            categoryIds: [],
            accountIds: [],
            cardIds: [],
            hasAttachments: false,
            isDivided: false,
            page,
            pageSize: aiTransactionsPageSize,
          },
          false,
        );
        items.push(...result.items);
        if (result.items.length < aiTransactionsPageSize || items.length >= result.total) break;
      }
      return items;
    },
    listAccounts: (userId, period) => accountsService.list(userId, period),
    listCards: (userId, period) => cardsService.list(userId, period),
    listBudgets: async (userId, period) => (await budgetsService.list(userId, { period })).items,
    listGoals: (userId) => goalsService.list(userId),
  },
});
const aiDataSharingService = createAiDataSharingService(aiDataSharingRepository, aiContextService);
const aiDataSharingRoute = createAiDataSharingRoute(aiDataSharingService);
const aiChatsRoute = createAiChatsRoute(
  createAiChatsService({
    repository: aiChatsRepository,
    context: aiContextService,
    providers: aiProvidersService,
    runner: aiServiceGateway,
    dataSharing: aiDataSharingService,
  }),
);
const aiDiagnosesRoute = createAiDiagnosesRoute(
  createAiDiagnosesService({
    repository: aiDiagnosesRepository,
    context: aiContextService,
    providers: aiProvidersService,
    runner: aiServiceGateway,
    dataSharing: aiDataSharingService,
  }),
);
const inboxRulesRoute = createInboxRulesRoute(createInboxRulesService(inboxRulesRepository));
const companionInboxRoute = createCompanionInboxRoute(inboxService);
const notificationsRoute = createNotificationsRoute(
  createNotificationsService(
    notificationsRepository,
    {
      bills: billsService,
      budgets: budgetsService,
      inbox: inboxService,
      invoices: invoicesService,
      externalExpenses: externalExpensesService,
      notes: notesService,
    },
    preferencesService,
  ),
);
const requireAuth = createRequireAuth(apiTokensService);
const requireDeviceToken = createRequireDeviceToken(deviceTokensService);

const corsOrigins = parseCsvEnv(getRequiredProductionEnv("CORS_ORIGIN", "http://localhost:7002"));

if (corsOrigins.includes("*")) {
  throw new Error("CORS_ORIGIN cannot include wildcard origins when credentials are enabled");
}

const mutationRateLimitConfig = resolveMutationRateLimitConfig();
if (!mutationRateLimitConfig.enabled) {
  console.warn(
    "[Security] API mutation rate limiting is disabled (API_RATE_LIMIT_ENABLED=false). Authentication rate limits remain active.",
  );
}

function createApiMutationRateLimit(
  options: Omit<Parameters<typeof createMutationRateLimit>[0], "enabled" | "multiplier">,
) {
  return createMutationRateLimit({
    ...options,
    // Scripts have their own budgets, so a runaway one never blocks its owner in the interface.
    key: (context) => {
      const key = options.key(context);
      return key !== null && context.get("usesApiToken") ? `api-token:${key}` : key;
    },
    enabled: mutationRateLimitConfig.enabled,
    multiplier: mutationRateLimitConfig.multiplier,
  });
}

app.use("*", securityHeaders);

app.use(
  "*",
  cors({
    origin: corsOrigins,
    allowHeaders: ["Content-Type", "Authorization"],
    allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  }),
);

app.use("/api/auth/*", privateCache);
app.use("/accounts", privateCache);
app.use("/accounts/*", privateCache);
app.use("/accounts", requireAuth);
app.use("/accounts/*", requireAuth);
app.use("/cards", privateCache);
app.use("/cards/*", privateCache);
app.use("/cards", requireAuth);
app.use("/cards/*", requireAuth);
app.use("/budgets", privateCache);
app.use("/budgets/*", privateCache);
app.use("/budgets", requireAuth);
app.use("/budgets/*", requireAuth);
app.use("/budget-rule", privateCache);
app.use("/budget-rule/*", privateCache);
app.use("/budget-rule", requireAuth);
app.use("/budget-rule/*", requireAuth);
app.use(
  "/budget-rule/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 60,
    key: (context) => `budget-rule:${context.get("userId")}`,
  }),
);
app.use("/goals", privateCache);
app.use("/goals/*", privateCache);
app.use("/goals", requireAuth);
app.use("/goals/*", requireAuth);
app.use(
  "/goals/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 60,
    key: (context) => `goals:${context.get("userId")}`,
  }),
);
app.use("/debts", privateCache);
app.use("/debts/*", privateCache);
app.use("/debts", requireAuth);
app.use("/debts/*", requireAuth);
app.use(
  "/debts/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 60,
    key: (context) => `debts:${context.get("userId")}`,
  }),
);
app.use("/calendar", privateCache);
app.use("/calendar", requireAuth);
app.use("/bills", privateCache);
app.use("/bills/*", privateCache);
app.use("/bills", requireAuth);
app.use("/bills/*", requireAuth);
app.use("/tags", privateCache);
app.use("/tags/*", privateCache);
app.use("/tags", requireAuth);
app.use("/tags/*", requireAuth);
app.use("/categories", privateCache);
app.use("/categories/*", privateCache);
app.use("/categories", requireAuth);
app.use("/categories/*", requireAuth);
app.use("/people", privateCache);
app.use("/people/*", privateCache);
app.use("/people", requireAuth);
app.use("/people/*", requireAuth);
app.use("/person-reports/*", privateCache);
app.use("/person-reports/*", requireAuth);
app.use(
  "/person-reports/*",
  createApiMutationRateLimit({
    windowMs: 10 * 60_000,
    max: 10,
    // Emails sent and schedule changes have separate budgets, so editing the rules never uses up
    // the deliveries.
    key: (context) =>
      `${context.req.path.endsWith("/schedule") ? "person-report-schedule" : "person-report-delivery"}:${context.get("userId")}`,
  }),
);
app.use("/person-settlements", privateCache);
app.use("/person-settlements/*", privateCache);
app.use("/person-settlements", requireAuth);
app.use("/person-settlements/*", requireAuth);
app.use("/person-connections", privateCache);
app.use("/person-connections/*", privateCache);
app.use("/person-connections", requireAuth);
app.use("/person-connections/*", requireAuth);
app.use(
  "/person-connections/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) => `connection:${context.get("userId")}`,
  }),
);
app.use("/external-expenses", privateCache);
app.use("/external-expenses/*", privateCache);
app.use("/external-expenses", requireAuth);
app.use("/external-expenses/*", requireAuth);
app.use(
  "/external-expenses",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `external-expenses:${context.get("userId")}`,
  }),
);
app.use(
  "/external-expenses/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `external-expenses:${context.get("userId")}`,
  }),
);
app.use("/recurring-transactions/*", privateCache);
app.use("/recurring-transactions/*", requireAuth);
app.use("/recurring-expenses", privateCache);
app.use("/recurring-expenses/*", privateCache);
app.use("/recurring-expenses", requireAuth);
app.use("/recurring-expenses/*", requireAuth);
app.use("/notes", privateCache);
app.use("/notes/*", privateCache);
app.use("/notes", requireAuth);
app.use("/notes/*", requireAuth);
app.use("/transactions", privateCache);
app.use("/transactions/*", privateCache);
app.use("/transactions", requireAuth);
app.use("/transactions/*", requireAuth);
app.use(
  "/transactions/bulk/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `transactions-bulk:${context.get("userId")}`,
  }),
);
app.use("/dashboard", privateCache);
app.use("/dashboard/*", privateCache);
app.use("/dashboard", requireAuth);
app.use("/dashboard/*", requireAuth);
for (const path of [
  "/ai-providers",
  "/ai-providers/*",
  "/ai-data-sharing",
  "/ai-data-sharing/*",
  "/ai-chats",
  "/ai-chats/*",
  "/ai-diagnoses",
  "/ai-diagnoses/*",
  "/ai-tools",
  "/ai-tools/*",
]) {
  app.use(path, privateCache);
  app.use(path, requireAuth);
}
app.use(
  "/ai-providers/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) => `ai-providers:${context.get("userId")}`,
  }),
);
app.use(
  "/ai-tools/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) => `ai-tools:${context.get("userId")}`,
  }),
);
app.use(
  "/ai-chats/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `ai-chats:${context.get("userId")}`,
  }),
);
for (const path of ["/ai-data-sharing", "/ai-data-sharing/*"]) {
  app.use(
    path,
    createApiMutationRateLimit({
      windowMs: 60_000,
      max: 20,
      key: (context) => `ai-data-sharing:${context.get("userId")}`,
    }),
  );
}
app.use(
  "/ai-diagnoses",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 3,
    key: (context) => `ai-diagnoses:${context.get("userId")}`,
  }),
);
app.use(
  "/ai-diagnoses/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 20,
    key: (context) => `ai-diagnoses-changes:${context.get("userId")}`,
  }),
);
app.use("/invoices", privateCache);
app.use("/invoices/*", privateCache);
app.use("/invoices", requireAuth);
app.use("/invoices/*", requireAuth);
app.use("/establishments", privateCache);
app.use("/establishments/*", privateCache);
app.use("/establishments", requireAuth);
app.use("/establishments/*", requireAuth);
app.use("/attachments", privateCache);
app.use("/attachments/*", privateCache);
app.use("/attachments", requireAuth);
app.use("/attachments/*", requireAuth);
app.use("/reports/*", privateCache);
app.use("/reports/*", requireAuth);
app.use("/settings", privateCache);
app.use("/settings/*", privateCache);
app.use("/settings", requireAuth);
app.use("/settings/*", requireAuth);
app.use(
  "/settings/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 5,
    key: (context) => `settings:${context.get("userId")}`,
  }),
);
for (const path of ["/due-date-rules", "/due-date-rules/*"]) {
  app.use(path, privateCache);
  app.use(path, requireAuth);
  app.use(
    path,
    createApiMutationRateLimit({
      windowMs: 60_000,
      max: 30,
      key: (context) => `due-date-rules:${context.get("userId")}`,
    }),
  );
}
app.use("/preferences", privateCache);
app.use("/preferences/*", privateCache);
app.use("/preferences", requireAuth);
app.use("/preferences/*", requireAuth);
app.use("/device-tokens", privateCache);
app.use("/device-tokens/*", privateCache);
app.use("/device-tokens", requireAuth);
app.use("/device-tokens/*", requireAuth);
app.use(
  "/device-tokens",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 5,
    key: (context) => `user:${context.get("userId")}`,
  }),
);
app.use(
  "/device-tokens/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 5,
    key: (context) => `user:${context.get("userId")}`,
  }),
);
for (const path of ["/api-tokens", "/api-tokens/*"]) {
  app.use(path, privateCache);
  app.use(path, requireAuth);
}
app.use(
  "/api-tokens/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 5,
    key: (context) => `api-tokens:${context.get("userId")}`,
  }),
);
for (const path of ["/mcp-connections", "/mcp-connections/*"]) {
  app.use(path, privateCache);
  app.use(path, requireAuth);
}
app.use(
  "/mcp-connections/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 20,
    key: (context) => `mcp-connections:${context.get("userId")}`,
  }),
);
app.use("/mobile-pairing", privateCache);
app.use("/mobile-pairing/*", privateCache);
app.use("/mobile-pairing", requireAuth);
app.use("/mobile-pairing/*", requireAuth);
app.use(
  "/mobile-pairing",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) => `mobile-pairing:${context.get("userId")}`,
  }),
);
app.use(
  "/mobile-pairing/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) => `mobile-pairing:${context.get("userId")}`,
  }),
);
app.use("/api/auth/mobile/*", privateCache);
// Keep unauthenticated mobile pairing exchange rate-limited even when API_RATE_LIMIT_ENABLED=false.
app.use(
  "/api/auth/mobile/*",
  createMutationRateLimit({
    windowMs: 60_000,
    max: 10,
    key: (context) =>
      `mobile-pair-exchange:${context.req.header("x-forwarded-for")?.split(",")[0]?.trim() || "global"}`,
  }),
);
app.use("/inbox", privateCache);
app.use("/inbox/*", privateCache);
app.use("/inbox", requireAuth);
app.use("/inbox/*", requireAuth);
app.use(
  "/inbox/confirm-suggested",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `inbox-confirm-suggested:${context.get("userId")}`,
  }),
);
app.use("/inbox-rules", privateCache);
app.use("/inbox-rules/*", privateCache);
app.use("/inbox-rules", requireAuth);
app.use("/inbox-rules/*", requireAuth);
app.use(
  "/inbox-rules",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `inbox-rules:${context.get("userId")}`,
  }),
);
app.use(
  "/inbox-rules/*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 30,
    key: (context) => `inbox-rules:${context.get("userId")}`,
  }),
);
app.use("/notifications", privateCache);
app.use("/notifications/*", privateCache);
app.use("/notifications", requireAuth);
app.use("/notifications/*", requireAuth);
app.use("/releases", privateCache);
app.use("/releases/*", privateCache);
app.use("/releases", requireAuth);
app.use("/releases/*", requireAuth);
app.use("/api/auth/device/verify", privateCache);
app.use("/api/inbox", privateCache);
app.use("/api/inbox/*", privateCache);
app.use(
  "/api/inbox",
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (context) => context.json({ error: "Conteúdo muito grande" }, 413),
  }),
);
app.use(
  "/api/inbox/batch",
  bodyLimit({
    maxSize: 256 * 1024,
    onError: (context) => context.json({ error: "Conteúdo muito grande" }, 413),
  }),
);
app.use("/api/auth/device/verify", requireDeviceToken);
app.use(
  "/api/auth/device/verify",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 20,
    key: (context) => `device:${context.get("deviceTokenId")}`,
    onLimit: (context) =>
      context.json({ valid: false as const, error: "Muitas solicitações" }, 429),
  }),
);
app.use("/api/inbox", requireDeviceToken);
app.use("/api/inbox/*", requireDeviceToken);
app.use(
  "/api/inbox",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 100,
    key: (context) => `device:${context.get("deviceTokenId")}`,
    onLimit: (context) => context.json({ error: "Muitas solicitações" }, 429),
  }),
);
app.use(
  "/api/inbox/batch",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 20,
    key: (context) => `device:${context.get("deviceTokenId")}`,
    onLimit: (context) => context.json({ error: "Muitas solicitações" }, 429),
  }),
);

// Mounted before the general limit: MCP reads are POST requests and must not use up the writes.
if (mcpOAuthConfiguration.enabled) {
  app.use("/mcp", privateCache);
  app.use(
    "/mcp",
    createRequireMcpToken({
      apiTokens: apiTokensService,
      connections: mcpConnectionsService,
      allowedOrigins: corsOrigins,
      resourceMetadataUrl: mcpOAuthConfiguration.resourceMetadataUrl,
    }),
  );
  app.route("/.well-known", createMcpOAuthMetadataRoute(mcpOAuthConfiguration));
  app.use(
    "/mcp",
    createApiMutationRateLimit({
      windowMs: 60_000,
      max: 120,
      key: (context) => `mcp:${context.get("userId")}`,
    }),
  );
  app.route(
    "/mcp",
    createMcpRoute(
      createMcpService({
        accounts: accountsService,
        bills: billsService,
        budgets: budgetsService,
        cards: cardsService,
        categories: categoriesService,
        categoryTrends: categoryTrendsService,
        dashboard: dashboardService,
        goals: goalsService,
        invoices: invoicesService,
        people: peopleService,
        tags: tagsService,
        transactions: transactionsService,
      }),
      applicationVersion,
    ),
  );
}

app.use(
  "*",
  createApiMutationRateLimit({
    windowMs: 60_000,
    max: 120,
    key: (context) => {
      const userId = context.get("userId");
      return userId ? `user:${userId}` : null;
    },
  }),
);

app.use(
  "/api/auth/oauth2/*",
  bodyLimit({
    maxSize: 16 * 1024,
    onError: (context) =>
      context.json({ error: "invalid_request", error_description: "Request body too large" }, 413),
  }),
);
app.use("/api/auth/*", createMcpOAuthGuard(mcpOAuthConfiguration));
// These requests come from strangers, so they stay limited even when API_RATE_LIMIT_ENABLED=false.
// The web server hides the address of who is calling, so each client has its own count instead.
for (const { path, method, max } of [
  { path: "register", method: "POST", max: 10 },
  { path: "authorize", method: "GET", max: 30 },
  { path: "token", method: "POST", max: 30 },
  { path: "revoke", method: "POST", max: 30 },
]) {
  app.use(
    `/api/auth/oauth2/${path}`,
    createMutationRateLimit({
      windowMs: 60_000,
      max,
      methods: new Set([method]),
      key: (context) => `mcp-oauth:${context.get("oauthClientId") ?? "all"}`,
      onLimit: (context) =>
        context.json(
          { error: "temporarily_unavailable", error_description: "Too many requests" },
          429,
        ),
    }),
  );
}
for (const path of ["register", "token"]) {
  app.use(`/api/auth/oauth2/${path}`, async (_context, next) => {
    await next();
    await mcpConnectionsService.pruneWhenDue();
  });
}

app.use("/api/auth/*", async (context, next) => {
  if (
    context.req.path.startsWith("/api/auth/device/") ||
    context.req.path.startsWith("/api/auth/mobile/") ||
    !["GET", "POST"].includes(context.req.method)
  ) {
    await next();
    return;
  }
  const response = await auth.handler(context.req.raw);
  const isBrowserRequest = Boolean(
    context.req.header("origin") ||
      context.req.header("sec-fetch-site") ||
      context.req.header("sec-fetch-mode") ||
      context.req.header("sec-fetch-dest"),
  );
  if (!isBrowserRequest || !response.headers.has("set-auth-token")) {
    return response;
  }
  // Keep browser sessions strictly HttpOnly by stripping the bearer header from browser responses.
  const headers = new Headers(response.headers);
  headers.delete("set-auth-token");
  const exposed = headers
    .get("access-control-expose-headers")
    ?.split(",")
    .map((header) => header.trim())
    .filter((header) => header && header.toLowerCase() !== "set-auth-token");
  if (exposed?.length) headers.set("access-control-expose-headers", exposed.join(", "));
  else headers.delete("access-control-expose-headers");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
});

app.route("/auth-config", createAuthConfigRoute(createAuthConfigService(authConfiguration)));
app.route("/api/auth/device", companionDeviceRoute);
app.route("/api/auth/mobile", mobileAuthRoute);
app.route("/accounts", accountsRoute);
app.route("/cards", cardsRoute);
app.route("/budgets", budgetsRoute);
app.route("/budget-rule", budgetRuleRoute);
app.route("/goals", goalsRoute);
app.route("/debts", debtsRoute);
app.route("/bills", billsRoute);
app.route("/calendar", calendarRoute);
app.route("/categories", categoriesRoute);
app.route("/tags", tagsRoute);
app.route("/people", peopleRoute);
app.route("/person-connections", personConnectionsRoute);
app.route("/person-reports", personReportsRoute);
app.route("/person-settlements", personSettlementsRoute);
app.route("/external-expenses", externalExpensesRoute);
app.route("/notes", notesRoute);
app.route("/recurring-transactions", recurringTransactionsRoute);
app.route("/recurring-expenses", recurringExpensesRoute);
app.route("/transactions", transactionsRoute);
app.route("/dashboard", dashboardRoute);
app.route("/ai-providers", aiProvidersRoute);
app.route("/ai-tools", aiToolsRoute);
app.route("/ai-chats", aiChatsRoute);
app.route("/ai-data-sharing", aiDataSharingRoute);
app.route("/ai-diagnoses", aiDiagnosesRoute);
app.route("/invoices", invoicesRoute);
app.route("/establishments", establishmentsRoute);
app.route("/attachments", attachmentsRoute);
app.route(
  "/reports/financial-distribution",
  createFinancialDistributionRoute(
    createFinancialDistributionService(financialDistributionRepository),
  ),
);
app.route("/reports/category-trends", categoryTrendsRoute);
app.route(
  "/reports/commitments",
  createCommitmentsRoute(createCommitmentsService(commitmentsRepository)),
);
app.route("/reports/installments", installmentsRoute);
app.route("/settings", settingsRoute);
app.route("/preferences", preferencesRoute);
app.route("/due-date-rules", dueDateRulesRoute);
app.route("/device-tokens", deviceTokensRoute);
app.route("/api-tokens", apiTokensRoute);
app.route("/mcp-connections", mcpConnectionsRoute);
app.route("/mobile-pairing", mobilePairingRoute);
app.route("/inbox", inboxRoute);
app.route("/inbox-rules", inboxRulesRoute);
app.route("/notifications", notificationsRoute);
app.route("/releases", releasesRoute);
app.route("/api/inbox", companionInboxRoute);

app.openapi(
  {
    method: "get",
    path: "/health",
    security: [],
    responses: {
      200: {
        description: "API health status",
        content: {
          "application/json": {
            schema: z.object({
              data: z.object({ status: z.literal("ok") }),
              error: z.null(),
            }),
          },
        },
      },
    },
  },
  (context) => context.json(ok({ status: "ok" as const })),
);

app.openapi(
  {
    method: "get",
    path: "/api/health",
    security: [],
    tags: ["Companion compatibility"],
    responses: {
      200: {
        description: "Companion-compatible API health status",
        content: {
          "application/json": {
            schema: z.object({
              status: z.literal("ok"),
              name: z.string(),
              version: z.string(),
              timestamp: z.iso.datetime(),
            }),
          },
        },
      },
    },
  },
  (context) =>
    context.json(
      {
        status: "ok" as const,
        name: "OpenMonetis",
        version: applicationVersion,
        timestamp: new Date().toISOString(),
      },
      200,
    ),
);

const openApiDocument = documentApiTokenSecurity(
  app.getOpenAPIDocument({
    openapi: "3.0.0",
    info: {
      title: "OpenMonetis API",
      version: applicationVersion,
      description: "API-first financial core for OpenMonetis V2 clients.",
    },
    servers: [
      {
        url: "/api/v1",
        description: "Versioned public OpenMonetis API",
      },
      {
        url: "/api-proxy",
        description: "Same-origin OpenMonetis web API proxy",
      },
    ],
    security: [{ sessionBearer: [] }, { secureSessionCookie: [] }, { sessionCookie: [] }],
  }),
);
app.get("/openapi.json", (context) => context.json(openApiDocument));

app.onError(errorHandler);
app.notFound(notFoundHandler);

const aiDataRetentionIntervalMs = 6 * 60 * 60_000;
const aiDataRetentionFirstRunMs = 60_000;

/**
 * Deletes AI chats and diagnoses past each person's retention, shortly after start and every six
 * hours. Each run is an idempotent delete, so several API instances may run it safely.
 */
export function startAiDataRetention() {
  const purge = async () => {
    try {
      const deleted = await aiDataSharingService.purgeExpired(new Date());
      if (deleted.chats || deleted.diagnoses) {
        console.log(JSON.stringify({ event: "ai_data_retention_purged", ...deleted }));
      }
    } catch (error) {
      console.error("AI data retention purge failed", error);
    }
  };
  setTimeout(purge, aiDataRetentionFirstRunMs).unref();
  setInterval(purge, aiDataRetentionIntervalMs).unref();
}

const personReportScheduleIntervalMs = 5 * 60_000;
const personReportScheduleFirstRunMs = 30_000;

/**
 * Sends the scheduled person reports, checking shortly after start and every five minutes. Only
 * one API instance runs at a time, and each run is idempotent per person and date.
 */
export function startPersonReportSchedule() {
  const run = async () => {
    try {
      const summary = await runPersonReportScheduleExclusively(() =>
        personReportsService.runScheduledDeliveries(),
      );
      if (summary) console.log(JSON.stringify({ event: "person_report_schedule_ran", ...summary }));
    } catch (error) {
      console.error("Person report schedule failed", error);
    }
  };
  setTimeout(run, personReportScheduleFirstRunMs).unref();
  setInterval(run, personReportScheduleIntervalMs).unref();
}

export { app };
