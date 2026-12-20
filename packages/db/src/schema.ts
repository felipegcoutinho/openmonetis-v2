import {
  aiChatFailureCodes,
  aiChatMessageRoles,
  aiChatMessageStatuses,
} from "@openmonetis/domain/ai-chats";
import { aiDataScopes, defaultAiDataRetentionDays } from "@openmonetis/domain/ai-data-sharing";
import {
  type AiDiagnosisActionKind,
  type AiDiagnosisChartKind,
  type AiDiagnosisSectionTone,
  aiDiagnosisFailureCodes,
  aiDiagnosisStatuses,
  aiDiagnosisVoices,
  type FinancialHealth,
} from "@openmonetis/domain/ai-diagnoses";
import { aiProviders } from "@openmonetis/domain/ai-providers";
import {
  aiToolEventActions,
  aiToolEventStatuses,
  aiToolFailureCodes,
} from "@openmonetis/domain/ai-tools";
import { type ApiTokenLifetimeInDays, apiTokenPermissions } from "@openmonetis/domain/api-tokens";
import { budgetBuckets } from "@openmonetis/domain/budget-rule";
import { debtEntryKinds } from "@openmonetis/domain/debts";
import type {
  DueDateAdjustmentDetails,
  DueDateRuleVersion,
} from "@openmonetis/domain/due-date-rules";
import {
  personReportDeliveryStatuses,
  personReportDeliveryTriggers,
  personReportScheduleFrequencies,
  personReportSchedulePeriods,
} from "@openmonetis/domain/person-reports";
import { tagColors, tagStatuses } from "@openmonetis/domain/tags";
import { relations, sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const accountType = pgEnum("account_type", [
  "checking",
  "savings",
  "investment",
  "cash",
  "benefits",
  "other",
]);

export const applicationTheme = pgEnum("application_theme", ["system", "light", "dark"]);

export const mobileShortcutDestination = pgEnum("mobile_shortcut_destination", [
  "accounts",
  "cards",
  "budgets",
  "goals",
  "people",
  "categories",
  "notes",
  "attachments",
  "inbox",
]);
export const startPageDestination = pgEnum("start_page_destination", [
  "dashboard",
  "transactions",
  "accounts",
  "cards",
  "budgets",
  "inbox",
]);

export const cardBrand = pgEnum("card_brand", [
  "visa",
  "mastercard",
  "elo",
  "amex",
  "hipercard",
  "other",
]);

export const cardStatus = pgEnum("card_status", ["active", "inactive"]);
export const cardClosingRuleType = pgEnum("card_closing_rule_type", ["fixedDay", "daysBeforeDue"]);
export const cardClosingOffsetMode = pgEnum("card_closing_offset_mode", [
  "calendarDays",
  "weekdays",
]);

export const categoryType = pgEnum("category_type", ["income", "expense"]);

export const invoicePaymentStatus = pgEnum("invoice_payment_status", ["pending", "paid"]);

export const apiTokenPermission = pgEnum("api_token_permission", apiTokenPermissions);

export const inboxItemStatus = pgEnum("inbox_item_status", ["pending", "processed", "discarded"]);
export const inboxItemResolution = pgEnum("inbox_item_resolution", ["created", "reconciled"]);
export const inboxRuleMatchMode = pgEnum("inbox_rule_match_mode", ["all", "any"]);

export const noteKind = pgEnum("note_kind", ["text", "checklist", "task"]);

export const paymentMethod = pgEnum("payment_method", [
  "credit_card",
  "debit_card",
  "pix",
  "cash",
  "boleto",
  "benefits",
  "bank_transfer",
]);

export const personRole = pgEnum("person_role", ["admin", "external"]);

export const personStatus = pgEnum("person_status", ["active", "inactive"]);

export const personConnectionInvitationStatus = pgEnum("person_connection_invitation_status", [
  "pending",
  "claimed",
  "confirmed",
  "cancelled",
  "expired",
]);

export const personConnectionStatus = pgEnum("person_connection_status", ["active", "revoked"]);

export const externalExpenseStatus = pgEnum("external_expense_status", [
  "pending",
  "imported",
  "ignored",
]);
export const externalExpenseSourceKind = pgEnum("external_expense_source_kind", [
  "transaction",
  "installmentSeries",
  "recurringOccurrence",
]);

export const recurrenceFrequency = pgEnum("recurrence_frequency", [
  "weekly",
  "biweekly",
  "monthly",
  "bimonthly",
  "quarterly",
  "semiannual",
  "annual",
]);

export const recurringRuleStatus = pgEnum("recurring_rule_status", [
  "active",
  "paused",
  "cancelled",
]);

export const transactionCondition = pgEnum("transaction_condition", [
  "single",
  "installment",
  "recurring",
]);

export const transactionType = pgEnum("transaction_type", ["income", "expense", "transfer"]);

export const transactionOrigin = pgEnum("transaction_origin", [
  "regular",
  "invoicePayment",
  "refund",
  "accountBalanceAdjustment",
  "invoiceAdjustment",
  "personSettlement",
  "lateCharge",
  "debtPayment",
  "recordedDebtPayment",
]);

export const user = pgTable(
  "user",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    image: text("image"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    uniqueIndex("user_email_lower_unique").on(sql`lower(${table.email})`),
    check("user_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
  ],
);

export const session = pgTable(
  "session",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [index("session_user_id_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    issuer: text("issuer"),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("account_user_id_idx").on(table.userId),
    uniqueIndex("account_issuer_account_unique").on(table.issuer, table.accountId),
  ],
);

export const verification = pgTable(
  "verification",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const passkey = pgTable(
  "passkey",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    name: varchar("name", { length: 120 }),
    publicKey: text("public_key").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    credentialID: text("credential_id").notNull(),
    counter: integer("counter").notNull(),
    deviceType: text("device_type").notNull(),
    backedUp: boolean("backed_up").notNull(),
    transports: text("transports"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    aaguid: text("aaguid"),
  },
  (table) => [
    index("passkey_user_id_idx").on(table.userId),
    uniqueIndex("passkey_credential_id_unique").on(table.credentialID),
  ],
);

// Tables of the Better Auth OAuth provider, used only by MCP connections. The plugin finds them by
// the exported name and writes every column by its key, so neither can be renamed.
const oauthTimestamp = (name: string) => timestamp(name, { withTimezone: true });

export const oauthClient = pgTable(
  "oauth_client",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    clientId: text("client_id").notNull().unique(),
    clientSecret: text("client_secret"),
    clientDiscoveryId: text("client_discovery_id"),
    disabled: boolean("disabled").default(false),
    skipConsent: boolean("skip_consent"),
    enableEndSession: boolean("enable_end_session"),
    subjectType: text("subject_type"),
    scopes: text("scopes").array(),
    clientCredentialsScopes: text("client_credentials_scopes").array().default([]),
    userId: uuid("user_id").references(() => user.id, { onDelete: "set null" }),
    createdAt: oauthTimestamp("created_at").defaultNow(),
    updatedAt: oauthTimestamp("updated_at").defaultNow(),
    name: text("name"),
    uri: text("uri"),
    icon: text("icon"),
    contacts: text("contacts").array(),
    tos: text("tos"),
    policy: text("policy"),
    softwareId: text("software_id"),
    softwareVersion: text("software_version"),
    softwareStatement: text("software_statement"),
    redirectUris: text("redirect_uris").array().notNull(),
    postLogoutRedirectUris: text("post_logout_redirect_uris").array(),
    backchannelLogoutUri: text("backchannel_logout_uri"),
    backchannelLogoutSessionRequired: boolean("backchannel_logout_session_required"),
    tokenEndpointAuthMethod: text("token_endpoint_auth_method"),
    applicationType: text("application_type"),
    jwks: text("jwks"),
    jwksUri: text("jwks_uri"),
    grantTypes: text("grant_types").array(),
    responseTypes: text("response_types").array(),
    requirePKCE: boolean("require_pkce"),
    dpopBoundAccessTokens: boolean("dpop_bound_access_tokens").default(false),
    referenceId: text("reference_id"),
    metadata: jsonb("metadata"),
  },
  (table) => [
    index("oauth_client_user_id_idx").on(table.userId),
    index("oauth_client_updated_at_idx").on(table.updatedAt),
  ],
);

export const oauthResource = pgTable("oauth_resource", {
  id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
  identifier: text("identifier").notNull().unique(),
  name: text("name").notNull(),
  accessTokenTtl: integer("access_token_ttl"),
  refreshTokenTtl: integer("refresh_token_ttl"),
  signingAlgorithm: text("signing_algorithm"),
  signingKeyId: text("signing_key_id"),
  allowedScopes: text("allowed_scopes").array(),
  customClaims: jsonb("custom_claims"),
  dpopBoundAccessTokensRequired: boolean("dpop_bound_access_tokens_required").default(false),
  disabled: boolean("disabled").default(false),
  createdAt: oauthTimestamp("created_at").defaultNow(),
  updatedAt: oauthTimestamp("updated_at").defaultNow(),
  policyVersion: integer("policy_version").default(1),
  metadata: jsonb("metadata"),
});

export const oauthClientResource = pgTable(
  "oauth_client_resource",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    resourceId: text("resource_id")
      .notNull()
      .references(() => oauthResource.identifier, { onDelete: "cascade" }),
    metadata: jsonb("metadata"),
    createdAt: oauthTimestamp("created_at").defaultNow(),
  },
  (table) => [
    uniqueIndex("oauth_client_resource_unique").on(table.clientId, table.resourceId),
    index("oauth_client_resource_resource_id_idx").on(table.resourceId),
  ],
);

export const oauthRefreshToken = pgTable(
  "oauth_refresh_token",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    expiresAt: oauthTimestamp("expires_at").notNull(),
    createdAt: oauthTimestamp("created_at").notNull().defaultNow(),
    revoked: oauthTimestamp("revoked"),
    rotatedAt: oauthTimestamp("rotated_at"),
    rotationReplayResponse: text("rotation_replay_response"),
    rotationReplayExpiresAt: oauthTimestamp("rotation_replay_expires_at"),
    authTime: oauthTimestamp("auth_time"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_refresh_token_client_id_idx").on(table.clientId),
    index("oauth_refresh_token_session_id_idx").on(table.sessionId),
    index("oauth_refresh_token_user_id_idx").on(table.userId),
    index("oauth_refresh_token_authorization_code_id_idx").on(table.authorizationCodeId),
    index("oauth_refresh_token_expires_at_idx").on(table.expiresAt),
  ],
);

export const oauthAccessToken = pgTable(
  "oauth_access_token",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    token: text("token").notNull().unique(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    sessionId: uuid("session_id").references(() => session.id, { onDelete: "set null" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    authorizationCodeId: text("authorization_code_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    refreshId: uuid("refresh_id").references(() => oauthRefreshToken.id, { onDelete: "cascade" }),
    expiresAt: oauthTimestamp("expires_at").notNull(),
    createdAt: oauthTimestamp("created_at").notNull().defaultNow(),
    revoked: oauthTimestamp("revoked"),
    confirmation: jsonb("confirmation"),
    scopes: text("scopes").array().notNull(),
  },
  (table) => [
    index("oauth_access_token_client_id_idx").on(table.clientId),
    index("oauth_access_token_session_id_idx").on(table.sessionId),
    index("oauth_access_token_user_id_idx").on(table.userId),
    index("oauth_access_token_authorization_code_id_idx").on(table.authorizationCodeId),
    index("oauth_access_token_refresh_id_idx").on(table.refreshId),
    index("oauth_access_token_expires_at_idx").on(table.expiresAt),
  ],
);

export const oauthConsent = pgTable(
  "oauth_consent",
  {
    id: uuid("id").default(sql`pg_catalog.gen_random_uuid()`).primaryKey(),
    clientId: text("client_id")
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: "cascade" }),
    userId: uuid("user_id").references(() => user.id, { onDelete: "cascade" }),
    referenceId: text("reference_id"),
    resources: text("resources").array(),
    requestedUserInfoClaims: text("requested_user_info_claims").array(),
    scopes: text("scopes").array().notNull(),
    createdAt: oauthTimestamp("created_at").notNull().defaultNow(),
    updatedAt: oauthTimestamp("updated_at").notNull().defaultNow(),
  },
  (table) => [
    index("oauth_consent_client_id_idx").on(table.clientId),
    index("oauth_consent_user_id_idx").on(table.userId),
  ],
);

// Required by the plugin at startup. It stays empty: only clients without credentials can register.
export const oauthClientAssertion = pgTable("oauth_client_assertion", {
  id: text("id").primaryKey(),
  expiresAt: oauthTimestamp("expires_at").notNull(),
});

export const dashboardPreferences = pgTable("dashboard_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  widgetOrder: jsonb("widget_order").$type<string[]>().notNull(),
  hiddenWidgets: jsonb("hidden_widgets").$type<string[]>().notNull(),
  createdAt: timestamp("created_at").notNull().defaultNow(),
  updatedAt: timestamp("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const notificationStates = pgTable(
  "notification_states",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    notificationKey: varchar("notification_key", { length: 220 }).notNull(),
    fingerprint: varchar("fingerprint", { length: 180 }).notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
    archivedAt: timestamp("archived_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.notificationKey] }),
    index("notification_states_user_archived_idx").on(table.userId, table.archivedAt),
  ],
);

export const people = pgTable(
  "people",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    email: varchar("email", { length: 320 }),
    avatarUrl: text("avatar_url"),
    providerAvatarUrl: text("provider_avatar_url"),
    role: personRole("role").notNull().default("external"),
    status: personStatus("status").notNull().default("active"),
    note: text("note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("people_user_id_status_idx").on(table.userId, table.status),
    uniqueIndex("people_id_user_id_unique").on(table.id, table.userId),
    uniqueIndex("people_user_id_admin_unique").on(table.userId).where(sql`${table.role} = 'admin'`),
    check("people_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
  ],
);

export const personConnectionInvitations = pgTable(
  "person_connection_invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    claimedByUserId: uuid("claimed_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    confirmationCodeDigest: varchar("confirmation_code_digest", { length: 64 }),
    confirmationAttempts: integer("confirmation_attempts").notNull().default(0),
    status: personConnectionInvitationStatus("status").notNull().default("pending"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    confirmationExpiresAt: timestamp("confirmation_expires_at", { withTimezone: true }),
    claimedAt: timestamp("claimed_at", { withTimezone: true }),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("person_connection_invitations_token_digest_unique").on(table.tokenDigest),
    uniqueIndex("person_connection_invitations_id_participants_unique").on(
      table.id,
      table.ownerUserId,
      table.personId,
      table.claimedByUserId,
    ),
    uniqueIndex("person_connection_invitations_active_person_unique")
      .on(table.ownerUserId, table.personId)
      .where(sql`${table.status} in ('pending', 'claimed')`),
    index("person_connection_invitations_owner_status_idx").on(table.ownerUserId, table.status),
    index("person_connection_invitations_claimed_status_idx").on(
      table.claimedByUserId,
      table.status,
    ),
    foreignKey({
      name: "person_connection_invitations_person_owner_fk",
      columns: [table.personId, table.ownerUserId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("cascade"),
    check(
      "person_connection_invitations_claim_check",
      sql`(
        ${table.status} = 'pending'
        AND ${table.claimedByUserId} IS NULL
        AND ${table.confirmationCodeDigest} IS NULL
        AND ${table.claimedAt} IS NULL
        AND ${table.confirmationExpiresAt} IS NULL
      ) OR ${table.status} <> 'pending'`,
    ),
    check(
      "person_connection_invitations_attempts_nonnegative_check",
      sql`${table.confirmationAttempts} >= 0`,
    ),
  ],
);

export const personConnections = pgTable(
  "person_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invitationId: uuid("invitation_id")
      .notNull()
      .unique()
      .references(() => personConnectionInvitations.id, { onDelete: "restrict" }),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id").notNull(),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    status: personConnectionStatus("status").notNull().default("active"),
    connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedByUserId: uuid("revoked_by_user_id").references(() => user.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("person_connections_id_participants_unique").on(
      table.id,
      table.ownerUserId,
      table.recipientUserId,
    ),
    uniqueIndex("person_connections_active_person_unique")
      .on(table.ownerUserId, table.personId)
      .where(sql`${table.status} = 'active'`),
    uniqueIndex("person_connections_active_pair_unique")
      .on(table.ownerUserId, table.recipientUserId)
      .where(sql`${table.status} = 'active'`),
    index("person_connections_owner_status_idx").on(table.ownerUserId, table.status),
    index("person_connections_recipient_status_idx").on(table.recipientUserId, table.status),
    foreignKey({
      name: "person_connections_person_owner_fk",
      columns: [table.personId, table.ownerUserId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "person_connections_invitation_participants_fk",
      columns: [table.invitationId, table.ownerUserId, table.personId, table.recipientUserId],
      foreignColumns: [
        personConnectionInvitations.id,
        personConnectionInvitations.ownerUserId,
        personConnectionInvitations.personId,
        personConnectionInvitations.claimedByUserId,
      ],
    }).onDelete("restrict"),
    check(
      "person_connections_distinct_users_check",
      sql`${table.ownerUserId} <> ${table.recipientUserId}`,
    ),
    check(
      "person_connections_revoked_at_check",
      sql`(${table.status} = 'active' AND ${table.revokedAt} IS NULL AND ${table.revokedByUserId} IS NULL) OR (${table.status} = 'revoked' AND ${table.revokedAt} IS NOT NULL)`,
    ),
  ],
);

export const financialAccounts = pgTable(
  "financial_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    type: accountType("type").notNull(),
    logo: varchar("logo", { length: 255 }),
    note: text("note"),
    excludeFromBalance: boolean("exclude_from_balance").notNull().default(false),
    allowNegativeBalance: boolean("allow_negative_balance").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("financial_accounts_user_id_archived_idx").on(table.userId, table.isArchived),
    uniqueIndex("financial_accounts_id_user_id_unique").on(table.id, table.userId),
    check("financial_accounts_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
  ],
);

export const cards = pgTable(
  "cards",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => financialAccounts.id, { onDelete: "restrict", onUpdate: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    brand: cardBrand("brand").notNull().default("other"),
    closingDayPurchasesNextInvoice: boolean("closing_day_purchases_next_invoice")
      .notNull()
      .default(false),
    status: cardStatus("status").notNull().default("active"),
    closingDay: integer("closing_day"),
    closingRuleType: cardClosingRuleType("closing_rule_type").notNull().default("fixedDay"),
    closingOffsetDays: integer("closing_offset_days"),
    closingOffsetMode: cardClosingOffsetMode("closing_offset_mode"),
    dueDay: integer("due_day").notNull(),
    limit: numeric("limit", { precision: 12, scale: 2 }).notNull().default("0"),
    logo: varchar("logo", { length: 255 }),
    note: text("note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("cards_account_id_idx").on(table.accountId),
    index("cards_user_id_status_idx").on(table.userId, table.status),
    uniqueIndex("cards_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "cards_account_id_user_id_financial_accounts_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    check("cards_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("cards_limit_nonnegative_check", sql`${table.limit} >= 0`),
    check("cards_due_day_check", sql`${table.dueDay} BETWEEN 1 AND 31`),
    check(
      "cards_closing_rule_check",
      sql`(
        ${table.closingRuleType} = 'fixedDay'
        AND ${table.closingDay} BETWEEN 1 AND 31
        AND ${table.closingOffsetDays} IS NULL
        AND ${table.closingOffsetMode} IS NULL
      ) OR (
        ${table.closingRuleType} = 'daysBeforeDue'
        AND ${table.closingDay} IS NULL
        AND ${table.closingOffsetDays} BETWEEN 1 AND 31
        AND ${table.closingOffsetMode} IS NOT NULL
      )`,
    ),
  ],
);

export const userPreferences = pgTable(
  "user_preferences",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    theme: applicationTheme("theme").notNull().default("system"),
    // Palettes are plain text, not enums: the domain owns the list, so adding or retiring a palette
    // needs no migration, and a retired palette reads back as the default.
    lightPalette: text("light_palette").notNull().default("openmonetis"),
    darkPalette: text("dark_palette").notNull().default("openmonetis"),
    dashboardAtmosphere: boolean("dashboard_atmosphere").notNull().default(true),
    amoledDark: boolean("amoled_dark").notNull().default(false),
    dashboardQuickActionsExpanded: boolean("dashboard_quick_actions_expanded")
      .notNull()
      .default(true),
    hideValuesOnStart: boolean("hide_values_on_start").notNull().default(false),
    defaultPaymentMethod: paymentMethod("default_payment_method").notNull().default("credit_card"),
    defaultAccountId: uuid("default_account_id").references(() => financialAccounts.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    defaultCardId: uuid("default_card_id").references(() => cards.id, {
      onDelete: "set null",
      onUpdate: "cascade",
    }),
    notificationDueSoonDays: integer("notification_due_soon_days").notNull().default(5),
    transactionsPageSize: integer("transactions_page_size").notNull().default(30),
    mobileShortcut: mobileShortcutDestination("mobile_shortcut").notNull().default("accounts"),
    startPage: startPageDestination("start_page").notNull().default("dashboard"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("user_preferences_default_account_id_idx").on(table.defaultAccountId),
    index("user_preferences_default_card_id_idx").on(table.defaultCardId),
    check(
      "user_preferences_notification_due_soon_days_check",
      sql`${table.notificationDueSoonDays} in (1, 3, 5, 7)`,
    ),
    check(
      "user_preferences_transactions_page_size_check",
      sql`${table.transactionsPageSize} in (20, 30, 50)`,
    ),
  ],
);

export const categories = pgTable(
  "categories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    type: categoryType("type").notNull(),
    parentId: uuid("parent_id"),
    icon: varchar("icon", { length: 100 }),
    isSystem: boolean("is_system").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("categories_user_id_type_idx").on(table.userId, table.type),
    uniqueIndex("categories_user_id_name_type_unique")
      .on(table.userId, table.name, table.type)
      .where(sql`${table.parentId} is null`),
    uniqueIndex("categories_user_id_parent_name_type_unique")
      .on(table.userId, table.parentId, table.name, table.type)
      .where(sql`${table.parentId} is not null`),
    index("categories_user_id_parent_idx").on(table.userId, table.parentId),
    uniqueIndex("categories_id_user_id_type_unique").on(table.id, table.userId, table.type),
    foreignKey({
      columns: [table.parentId, table.userId, table.type],
      foreignColumns: [table.id, table.userId, table.type],
      name: "categories_parent_owner_type_fk",
    }).onDelete("no action"),
    check(
      "categories_parent_check",
      sql`${table.parentId} is null or (${table.parentId} <> ${table.id} and not ${table.isSystem})`,
    ),
    uniqueIndex("categories_id_user_id_unique").on(table.id, table.userId),
    check("categories_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
  ],
);

export const tagStatus = pgEnum("tag_status", tagStatuses);
export const tagColor = pgEnum("tag_color", tagColors);
export const budgetBucket = pgEnum("budget_bucket", budgetBuckets);

export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull(),
    nameKey: varchar("name_key", { length: 80 }).notNull(),
    status: tagStatus("status").notNull().default("active"),
    color: tagColor("color").notNull().default("neutral"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("tags_user_name_key_unique").on(table.userId, table.nameKey),
    uniqueIndex("tags_id_user_id_unique").on(table.id, table.userId),
    check("tags_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
  ],
);

export const establishmentLogos = pgTable(
  "establishment_logos",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    nameKey: varchar("name_key", { length: 180 }).notNull(),
    domain: varchar("domain", { length: 253 }).notNull(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [primaryKey({ columns: [table.userId, table.nameKey] })],
);

export const recurringTransactionSeries = pgTable(
  "recurring_transaction_series",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("recurring_transaction_series_user_id_idx").on(table.userId),
    uniqueIndex("recurring_transaction_series_id_user_id_unique").on(table.id, table.userId),
  ],
);

export const recurringTransactionRules = pgTable(
  "recurring_transaction_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    seriesId: uuid("series_id")
      .notNull()
      .references(() => recurringTransactionSeries.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    type: transactionType("type").notNull(),
    paymentMethod: paymentMethod("payment_method").notNull(),
    name: varchar("name", { length: 160 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    anchorDate: date("anchor_date", { mode: "date" }).notNull(),
    startDate: date("start_date", { mode: "date" }).notNull(),
    endDate: date("end_date", { mode: "date" }),
    recurrenceEndDate: date("recurrence_end_date", { mode: "date" }),
    frequency: recurrenceFrequency("frequency").notNull(),
    accountId: uuid("account_id").references(() => financialAccounts.id, { onDelete: "restrict" }),
    cardId: uuid("card_id").references(() => cards.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "restrict" }),
    sourceAccountId: uuid("source_account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    destinationAccountId: uuid("destination_account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    dueDate: date("due_date", { mode: "date" }),
    dueDateRuleExcluded: boolean("due_date_rule_excluded").notNull().default(false),
    isSettled: boolean("is_settled"),
    budgetBucket: budgetBucket("budget_bucket"),
    note: text("note"),
    status: recurringRuleStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("recurring_transaction_rules_user_status_start_idx").on(
      table.userId,
      table.status,
      table.startDate,
    ),
    index("recurring_transaction_rules_person_id_idx").on(table.personId),
    index("recurring_transaction_rules_series_id_idx").on(table.seriesId),
    index("recurring_transaction_rules_account_id_idx").on(table.accountId),
    index("recurring_transaction_rules_card_id_idx").on(table.cardId),
    index("recurring_transaction_rules_category_id_idx").on(table.categoryId),
    check(
      "recurring_transaction_rules_deadline_check",
      sql`${table.recurrenceEndDate} is null or ${table.recurrenceEndDate} >= ${table.anchorDate}`,
    ),
    index("recurring_transaction_rules_source_account_id_idx").on(table.sourceAccountId),
    index("recurring_transaction_rules_destination_account_id_idx").on(table.destinationAccountId),
    uniqueIndex("recurring_transaction_rules_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "recurring_transaction_rules_series_user_fk",
      columns: [table.seriesId, table.userId],
      foreignColumns: [recurringTransactionSeries.id, recurringTransactionSeries.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "recurring_transaction_rules_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_transaction_rules_account_user_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_transaction_rules_card_user_fk",
      columns: [table.cardId, table.userId],
      foreignColumns: [cards.id, cards.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_transaction_rules_category_user_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_transaction_rules_source_account_user_fk",
      columns: [table.sourceAccountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "recurring_transaction_rules_destination_account_user_fk",
      columns: [table.destinationAccountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    check("recurring_transaction_rules_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("recurring_transaction_rules_amount_nonzero_check", sql`${table.amount} <> 0`),
  ],
);

export const installmentSeries = pgTable(
  "installment_series",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    totalInstallments: integer("total_installments").notNull(),
    trackedFromInstallment: integer("tracked_from_installment").notNull(),
    originalAmount: numeric("original_amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("installment_series_user_id_idx").on(table.userId),
    uniqueIndex("installment_series_id_user_id_unique").on(table.id, table.userId),
    check(
      "installment_series_total_installments_check",
      sql`${table.totalInstallments} BETWEEN 2 AND 60`,
    ),
    check(
      "installment_series_tracked_from_installment_check",
      sql`${table.trackedFromInstallment} BETWEEN 1 AND ${table.totalInstallments}`,
    ),
    check("installment_series_original_amount_positive_check", sql`${table.originalAmount} > 0`),
  ],
);

export const transactions = pgTable(
  "transactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    type: transactionType("type").notNull(),
    origin: transactionOrigin("origin").notNull().default("regular"),
    condition: transactionCondition("condition").notNull().default("single"),
    paymentMethod: paymentMethod("payment_method"),
    name: varchar("name", { length: 160 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    settledAmount: numeric("settled_amount", { precision: 12, scale: 2 }),
    settledDate: date("settled_date", { mode: "date" }),
    purchaseDate: date("purchase_date", { mode: "date" }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    accountId: uuid("account_id").references(() => financialAccounts.id, { onDelete: "restrict" }),
    cardId: uuid("card_id").references(() => cards.id, { onDelete: "restrict" }),
    categoryId: uuid("category_id").references(() => categories.id, { onDelete: "restrict" }),
    sourceAccountId: uuid("source_account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    destinationAccountId: uuid("destination_account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    dueDate: date("due_date", { mode: "date" }),
    boletoPaymentDate: date("boleto_payment_date", { mode: "date" }),
    installmentCount: integer("installment_count"),
    currentInstallment: integer("current_installment"),
    seriesId: uuid("series_id"),
    transferId: uuid("transfer_id"),
    recurringRuleId: uuid("recurring_rule_id").references(() => recurringTransactionRules.id, {
      onDelete: "set null",
    }),
    // Interest and fines paid with a bill are an expense of their own, removed with the bill.
    lateChargeSourceTransactionId: uuid("late_charge_source_transaction_id"),
    lateChargeSourceOccurrenceId: uuid("late_charge_source_occurrence_id").references(
      () => recurringTransactionOccurrences.id,
      { onDelete: "cascade" },
    ),
    dueDateRuleExcluded: boolean("due_date_rule_excluded").notNull().default(false),
    frozenDueDate: date("frozen_due_date", { mode: "date" }),
    dueDateAdjustment: jsonb("due_date_adjustment").$type<DueDateAdjustmentDetails>(),
    isSettled: boolean("is_settled"),
    budgetBucket: budgetBucket("budget_bucket"),
    note: text("note"),
    importSourceFingerprint: varchar("import_source_fingerprint", { length: 64 }),
    importExternalId: varchar("import_external_id", { length: 255 }),
    importBatchId: uuid("import_batch_id"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("transactions_user_period_order_idx").on(
      table.userId,
      table.period,
      table.purchaseDate.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("transactions_user_purchase_order_idx").on(
      table.userId,
      table.purchaseDate.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("transactions_user_id_type_period_idx").on(table.userId, table.type, table.period),
    index("transactions_person_id_idx").on(table.personId),
    index("transactions_account_id_idx")
      .on(table.accountId)
      .where(sql`${table.accountId} IS NOT NULL`),
    index("transactions_card_id_idx").on(table.cardId).where(sql`${table.cardId} IS NOT NULL`),
    index("transactions_category_id_idx")
      .on(table.categoryId)
      .where(sql`${table.categoryId} IS NOT NULL`),
    index("transactions_source_account_id_idx")
      .on(table.sourceAccountId)
      .where(sql`${table.sourceAccountId} IS NOT NULL`),
    index("transactions_destination_account_id_idx")
      .on(table.destinationAccountId)
      .where(sql`${table.destinationAccountId} IS NOT NULL`),
    index("transactions_transfer_id_user_id_idx")
      .on(table.transferId, table.userId)
      .where(sql`${table.transferId} IS NOT NULL`),
    index("transactions_import_batch_user_id_idx")
      .on(table.importBatchId, table.userId)
      .where(sql`${table.importBatchId} IS NOT NULL`),
    uniqueIndex("transactions_import_source_external_user_unique")
      .on(table.userId, table.importSourceFingerprint, table.importExternalId)
      .where(sql`${table.importExternalId} IS NOT NULL`),
    uniqueIndex("transactions_user_id_series_current_installment_unique")
      .on(table.userId, table.seriesId, table.currentInstallment)
      .where(sql`${table.seriesId} IS NOT NULL`),
    uniqueIndex("transactions_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "transactions_person_id_user_id_people_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_account_id_user_id_financial_accounts_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_card_id_user_id_cards_fk",
      columns: [table.cardId, table.userId],
      foreignColumns: [cards.id, cards.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_category_id_user_id_categories_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_source_account_id_user_id_accounts_fk",
      columns: [table.sourceAccountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_destination_account_id_user_id_accounts_fk",
      columns: [table.destinationAccountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transactions_series_id_user_id_installment_series_fk",
      columns: [table.seriesId, table.userId],
      foreignColumns: [installmentSeries.id, installmentSeries.userId],
    }).onDelete("cascade"),
    index("transactions_recurring_rule_id_idx")
      .on(table.recurringRuleId)
      .where(sql`${table.recurringRuleId} IS NOT NULL`),
    foreignKey({
      name: "transactions_late_charge_source_transaction_user_fk",
      columns: [table.lateChargeSourceTransactionId, table.userId],
      foreignColumns: [table.id, table.userId],
    }).onDelete("cascade"),
    uniqueIndex("transactions_late_charge_source_transaction_unique")
      .on(table.lateChargeSourceTransactionId)
      .where(sql`${table.lateChargeSourceTransactionId} IS NOT NULL`),
    uniqueIndex("transactions_late_charge_source_occurrence_unique")
      .on(table.lateChargeSourceOccurrenceId)
      .where(sql`${table.lateChargeSourceOccurrenceId} IS NOT NULL`),
    check(
      "transactions_late_charge_single_source_check",
      sql`num_nonnulls(${table.lateChargeSourceTransactionId}, ${table.lateChargeSourceOccurrenceId}) <= 1`,
    ),
    check("transactions_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("transactions_amount_nonzero_check", sql`${table.amount} <> 0`),
    check(
      "transactions_period_format_check",
      sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      "transactions_installment_metadata_check",
      sql`(
        ${table.condition} = 'installment'
        AND ${table.installmentCount} IS NOT NULL
        AND ${table.installmentCount} BETWEEN 2 AND 60
        AND ${table.currentInstallment} IS NOT NULL
        AND ${table.currentInstallment} BETWEEN 1 AND ${table.installmentCount}
        AND ${table.seriesId} IS NOT NULL
      ) OR (
        ${table.condition} <> 'installment'
        AND ${table.installmentCount} IS NULL
        AND ${table.currentInstallment} IS NULL
        AND ${table.seriesId} IS NULL
      )`,
    ),
    check(
      "transactions_payment_method_origin_check",
      sql`(
        ${table.origin} = 'accountBalanceAdjustment'
        AND ${table.paymentMethod} IS NULL
      ) OR (
        ${table.origin} <> 'accountBalanceAdjustment'
        AND ${table.paymentMethod} IS NOT NULL
      )`,
    ),
  ],
);

export const transactionTags = pgTable(
  "transaction_tags",
  {
    userId: uuid("user_id").notNull(),
    transactionId: uuid("transaction_id").notNull(),
    tagId: uuid("tag_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.tagId] }),
    index("transaction_tags_user_tag_idx").on(table.userId, table.tagId),
    foreignKey({
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tagId, table.userId],
      foreignColumns: [tags.id, tags.userId],
    }).onDelete("cascade"),
  ],
);
export const recurringTransactionRuleTags = pgTable(
  "recurring_transaction_rule_tags",
  {
    userId: uuid("user_id").notNull(),
    recurringRuleId: uuid("recurring_rule_id").notNull(),
    tagId: uuid("tag_id").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.recurringRuleId, table.tagId] }),
    index("recurring_rule_tags_user_tag_idx").on(table.userId, table.tagId),
    foreignKey({
      columns: [table.recurringRuleId, table.userId],
      foreignColumns: [recurringTransactionRules.id, recurringTransactionRules.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.tagId, table.userId],
      foreignColumns: [tags.id, tags.userId],
    }).onDelete("cascade"),
  ],
);

export const deviceTokens = pgTable(
  "device_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull(),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    tokenPrefix: varchar("token_prefix", { length: 12 }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("device_tokens_token_digest_unique").on(table.tokenDigest),
    index("device_tokens_user_id_created_at_idx").on(table.userId, table.createdAt),
    check("device_tokens_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("device_tokens_expiration_check", sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const apiTokens = pgTable(
  "api_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 80 }).notNull(),
    permission: apiTokenPermission("permission").notNull(),
    lifetimeInDays: integer("lifetime_in_days").$type<ApiTokenLifetimeInDays>().notNull(),
    tokenDigest: varchar("token_digest", { length: 64 }).notNull(),
    tokenPrefix: varchar("token_prefix", { length: 12 }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("api_tokens_token_digest_unique").on(table.tokenDigest),
    index("api_tokens_user_id_created_at_idx").on(table.userId, table.createdAt),
    check("api_tokens_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("api_tokens_lifetime_check", sql`${table.lifetimeInDays} in (30, 90, 365)`),
    check("api_tokens_expiration_check", sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const inboxItems = pgTable(
  "inbox_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    deviceTokenId: uuid("device_token_id").references(() => deviceTokens.id, {
      onDelete: "set null",
    }),
    sourceApp: varchar("source_app", { length: 255 }).notNull(),
    sourceAppName: varchar("source_app_name", { length: 255 }),
    originalTitle: varchar("original_title", { length: 500 }),
    originalText: text("original_text").notNull(),
    notificationTimestamp: timestamp("notification_timestamp", { withTimezone: true }).notNull(),
    parsedName: varchar("parsed_name", { length: 160 }),
    parsedAmount: numeric("parsed_amount", { precision: 12, scale: 2 }),
    clientId: varchar("client_id", { length: 255 }).notNull(),
    payloadFingerprint: varchar("payload_fingerprint", { length: 64 }).notNull(),
    status: inboxItemStatus("status").notNull().default("pending"),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    resolution: inboxItemResolution("resolution"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    discardedAt: timestamp("discarded_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("inbox_items_user_id_client_id_unique").on(table.userId, table.clientId),
    index("inbox_items_user_id_status_notification_idx").on(
      table.userId,
      table.status,
      table.notificationTimestamp.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("inbox_items_user_id_status_source_notification_idx").on(
      table.userId,
      table.status,
      table.sourceAppName,
      table.notificationTimestamp.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("inbox_items_device_token_id_idx").on(table.deviceTokenId),
    index("inbox_items_transaction_id_idx").on(table.transactionId),
    uniqueIndex("inbox_items_user_id_transaction_id_unique")
      .on(table.userId, table.transactionId)
      .where(sql`${table.transactionId} IS NOT NULL`),
    check("inbox_items_source_app_not_blank_check", sql`btrim(${table.sourceApp}) <> ''`),
    check("inbox_items_original_text_not_blank_check", sql`btrim(${table.originalText}) <> ''`),
    check("inbox_items_client_id_not_blank_check", sql`btrim(${table.clientId}) <> ''`),
    check(
      "inbox_items_parsed_amount_positive_check",
      sql`${table.parsedAmount} IS NULL OR ${table.parsedAmount} > 0`,
    ),
    check(
      "inbox_items_status_metadata_check",
      sql`(
        ${table.status} = 'pending'
        AND ${table.transactionId} IS NULL
        AND ${table.resolution} IS NULL
        AND ${table.processedAt} IS NULL
        AND ${table.discardedAt} IS NULL
      ) OR (
        ${table.status} = 'processed'
        AND ${table.resolution} IS NOT NULL
        AND ${table.processedAt} IS NOT NULL
        AND ${table.discardedAt} IS NULL
      ) OR (
        ${table.status} = 'discarded'
        AND ${table.transactionId} IS NULL
        AND ${table.resolution} IS NULL
        AND ${table.processedAt} IS NULL
        AND ${table.discardedAt} IS NOT NULL
      )`,
    ),
  ],
);

export const inboxRules = pgTable(
  "inbox_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    priority: integer("priority").notNull().default(100),
    isActive: boolean("is_active").notNull().default(true),
    matchMode: inboxRuleMatchMode("match_mode").notNull().default("all"),
    conditions: jsonb("conditions").notNull(),
    categoryId: uuid("category_id"),
    personId: uuid("person_id"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("inbox_rules_user_id_name_unique").on(table.userId, table.name),
    uniqueIndex("inbox_rules_id_user_id_unique").on(table.id, table.userId),
    index("inbox_rules_user_id_active_priority_idx").on(
      table.userId,
      table.isActive,
      table.priority,
    ),
    foreignKey({
      name: "inbox_rules_category_user_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "inbox_rules_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("cascade"),
    check("inbox_rules_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("inbox_rules_priority_range_check", sql`${table.priority} between 0 and 9999`),
    check("inbox_rules_version_positive_check", sql`${table.version} > 0`),
    check(
      "inbox_rules_actions_required_check",
      sql`${table.categoryId} is not null or ${table.personId} is not null`,
    ),
    check(
      "inbox_rules_conditions_array_check",
      sql`jsonb_typeof(${table.conditions}) = 'array' and jsonb_array_length(${table.conditions}) between 1 and 5`,
    ),
  ],
);

/**
 * A statement row recognised as a transaction the user already had, instead of a new transaction.
 * Undoing the import batch removes the link and, when the import settled the transaction, the
 * settlement too, but never the transaction itself.
 */
export const transactionImportReconciliations = pgTable(
  "transaction_import_reconciliations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    batchId: uuid("batch_id").notNull(),
    transactionId: uuid("transaction_id").notNull(),
    sourceFingerprint: varchar("source_fingerprint", { length: 64 }).notNull(),
    externalId: varchar("external_id", { length: 255 }),
    settledByImport: boolean("settled_by_import").notNull().default(false),
    settledAmount: numeric("settled_amount", { precision: 12, scale: 2 }),
    settledDate: date("settled_date", { mode: "date" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("transaction_import_reconciliations_user_transaction_unique").on(
      table.userId,
      table.transactionId,
    ),
    uniqueIndex("transaction_import_reconciliations_user_source_external_unique")
      .on(table.userId, table.sourceFingerprint, table.externalId)
      .where(sql`${table.externalId} IS NOT NULL`),
    index("transaction_import_reconciliations_user_batch_idx").on(table.userId, table.batchId),
    index("transaction_import_reconciliations_transaction_id_idx").on(table.transactionId),
    foreignKey({
      name: "transaction_import_reconciliations_transaction_user_fk",
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    check(
      "transaction_import_reconciliations_settlement_check",
      sql`(${table.settledByImport} AND ${table.settledAmount} IS NOT NULL AND ${table.settledDate} IS NOT NULL)
        OR (NOT ${table.settledByImport} AND ${table.settledAmount} IS NULL AND ${table.settledDate} IS NULL)`,
    ),
  ],
);

export const importCategoryMappings = pgTable(
  "import_category_mappings",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    descriptionKey: varchar("description_key", { length: 160 }).notNull(),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade" }),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.descriptionKey] }),
    index("import_category_mappings_category_id_idx").on(table.categoryId),
    foreignKey({
      name: "import_category_mappings_category_user_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("cascade"),
  ],
);

export const transactionSplits = pgTable(
  "transaction_splits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    settledAmount: numeric("settled_amount", { precision: 12, scale: 2 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("transaction_splits_user_id_idx").on(table.userId),
    index("transaction_splits_person_id_user_id_idx").on(table.personId, table.userId),
    uniqueIndex("transaction_splits_transaction_person_unique").on(
      table.transactionId,
      table.personId,
    ),
    foreignKey({
      name: "transaction_splits_transaction_user_fk",
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "transaction_splits_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    check("transaction_splits_amount_nonzero_check", sql`${table.amount} <> 0`),
  ],
);

export const externalExpenses = pgTable(
  "external_expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id").notNull(),
    ownerUserId: uuid("owner_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recipientUserId: uuid("recipient_user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceKind: externalExpenseSourceKind("source_kind").notNull().default("transaction"),
    sourceTransactionId: uuid("source_transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    sourceSeriesId: uuid("source_series_id").references(() => installmentSeries.id, {
      onDelete: "set null",
    }),
    sourceRecurringSeriesId: uuid("source_recurring_series_id").references(
      () => recurringTransactionSeries.id,
      { onDelete: "set null" },
    ),
    sourceRecurringRuleId: uuid("source_recurring_rule_id").references(
      () => recurringTransactionRules.id,
      { onDelete: "set null" },
    ),
    sourceOccurrenceDate: date("source_occurrence_date", { mode: "date" }),
    sourcePersonId: uuid("source_person_id").notNull(),
    importedTransactionId: uuid("imported_transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    status: externalExpenseStatus("status").notNull().default("pending"),
    sourceVersion: integer("source_version").notNull().default(1),
    name: varchar("name", { length: 160 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    purchaseDate: date("purchase_date", { mode: "date" }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    dueDate: date("due_date", { mode: "date" }),
    sourcePaymentMethod: paymentMethod("source_payment_method").notNull(),
    sourceCondition: transactionCondition("source_condition").notNull(),
    installmentCount: integer("installment_count"),
    currentInstallment: integer("current_installment"),
    sourceLabel: varchar("source_label", { length: 120 }),
    establishmentLogoDomain: varchar("establishment_logo_domain", { length: 253 }),
    importedAt: timestamp("imported_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("external_expenses_recipient_status_updated_idx").on(
      table.recipientUserId,
      table.status,
      table.updatedAt.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("external_expenses_recipient_updated_idx").on(
      table.recipientUserId,
      table.updatedAt.desc(),
      table.createdAt.desc(),
      table.id.desc(),
    ),
    index("external_expenses_source_transaction_idx").on(table.sourceTransactionId),
    index("external_expenses_source_series_idx").on(table.sourceSeriesId),
    index("external_expenses_source_recurring_series_idx").on(table.sourceRecurringSeriesId),
    index("external_expenses_imported_transaction_idx").on(table.importedTransactionId),
    index("external_expenses_connection_idx").on(table.connectionId),
    uniqueIndex("external_expenses_source_transaction_allocation_unique")
      .on(table.ownerUserId, table.sourceTransactionId, table.sourcePersonId)
      .where(sql`${table.sourceTransactionId} IS NOT NULL AND ${table.sourceSeriesId} IS NULL`),
    uniqueIndex("external_expenses_source_series_allocation_unique")
      .on(table.ownerUserId, table.sourceSeriesId, table.sourcePersonId)
      .where(sql`${table.sourceSeriesId} IS NOT NULL`),
    uniqueIndex("external_expenses_source_recurring_occurrence_allocation_unique")
      .on(
        table.ownerUserId,
        table.sourceRecurringSeriesId,
        table.sourceOccurrenceDate,
        table.sourcePersonId,
      )
      .where(sql`${table.sourceRecurringSeriesId} IS NOT NULL`),
    foreignKey({
      name: "external_expenses_connection_participants_fk",
      columns: [table.connectionId, table.ownerUserId, table.recipientUserId],
      foreignColumns: [
        personConnections.id,
        personConnections.ownerUserId,
        personConnections.recipientUserId,
      ],
    }).onDelete("restrict"),
    foreignKey({
      name: "external_expenses_source_person_owner_fk",
      columns: [table.sourcePersonId, table.ownerUserId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    check("external_expenses_source_version_positive_check", sql`${table.sourceVersion} > 0`),
    check("external_expenses_amount_positive_check", sql`${table.amount} > 0`),
    check("external_expenses_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check(
      "external_expenses_period_format_check",
      sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      "external_expenses_condition_check",
      sql`(
        ${table.sourceCondition} in ('single', 'recurring')
        AND ${table.installmentCount} IS NULL
        AND ${table.currentInstallment} IS NULL
      ) OR (
        ${table.sourceCondition} = 'installment'
        AND ${table.installmentCount} BETWEEN 2 AND 60
        AND ${table.currentInstallment} BETWEEN 1 AND ${table.installmentCount}
      )`,
    ),
    check(
      "external_expenses_source_kind_check",
      sql`(
        ${table.sourceKind} = 'transaction'
        AND (${table.sourceTransactionId} IS NOT NULL OR ${table.status} = 'imported')
        AND ${table.sourceSeriesId} IS NULL
        AND ${table.sourceRecurringSeriesId} IS NULL
        AND ${table.sourceRecurringRuleId} IS NULL
        AND ${table.sourceOccurrenceDate} IS NULL
      ) OR (
        ${table.sourceKind} = 'installmentSeries'
        AND (${table.sourceSeriesId} IS NOT NULL OR ${table.status} = 'imported')
        AND ${table.sourceRecurringSeriesId} IS NULL
        AND ${table.sourceRecurringRuleId} IS NULL
        AND ${table.sourceOccurrenceDate} IS NULL
      ) OR (
        ${table.sourceKind} = 'recurringOccurrence'
        AND ${table.sourceTransactionId} IS NULL
        AND ${table.sourceSeriesId} IS NULL
        AND (
          (${table.sourceRecurringSeriesId} IS NOT NULL AND ${table.sourceRecurringRuleId} IS NOT NULL)
          OR ${table.status} = 'imported'
        )
        AND ${table.sourceOccurrenceDate} IS NOT NULL
        AND ${table.sourceCondition} = 'recurring'
      )`,
    ),
  ],
);

export const aiProvider = pgEnum("ai_provider", aiProviders);
export const aiDiagnosisStatus = pgEnum("ai_diagnosis_status", aiDiagnosisStatuses);
export const aiDiagnosisFailureCode = pgEnum("ai_diagnosis_failure_code", aiDiagnosisFailureCodes);
export const aiDiagnosisVoice = pgEnum("ai_diagnosis_voice", aiDiagnosisVoices);
export const aiDataScope = pgEnum("ai_data_scope", aiDataScopes);
export const aiChatMessageRole = pgEnum("ai_chat_message_role", aiChatMessageRoles);
export const aiChatMessageStatus = pgEnum("ai_chat_message_status", aiChatMessageStatuses);
export const aiChatFailureCode = pgEnum("ai_chat_failure_code", aiChatFailureCodes);
export const aiToolEventAction = pgEnum("ai_tool_event_action", aiToolEventActions);
export const aiToolEventStatus = pgEnum("ai_tool_event_status", aiToolEventStatuses);
export const aiToolFailureCode = pgEnum("ai_tool_failure_code", aiToolFailureCodes);

export type AiDiagnosisResultRecord = {
  headline: string;
  summary: string;
  sections: Array<{ title: string; body: string; tone: AiDiagnosisSectionTone }>;
  charts: AiDiagnosisChartKind[];
  actions: Array<{
    kind: AiDiagnosisActionKind;
    label: string;
    reason: string;
    categoryId: string | null;
  }>;
};

/** Consent and connection record; the vendor sign-in itself lives only in the AI service. */
export const aiProviderConnections = pgTable(
  "ai_provider_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: aiProvider("provider").notNull(),
    consentedAt: timestamp("consented_at", { withTimezone: true }).notNull(),
    preferredModel: varchar("preferred_model", { length: 80 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("ai_provider_connections_user_id_provider_unique").on(table.userId, table.provider),
  ],
);

/** Data the person allows the AI diagnosis to send beyond the aggregates; none by default. */
export const aiDataSharing = pgTable("ai_data_sharing", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  scopes: aiDataScope("scopes").array().notNull().default(sql`'{}'`),
  /** Days AI chats and diagnoses are kept; null keeps them until the person deletes them. */
  retentionDays: integer("retention_days").default(defaultAiDataRetentionDays),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
});

export const aiDiagnoses = pgTable(
  "ai_diagnoses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    period: varchar("period", { length: 7 }).notNull(),
    provider: aiProvider("provider").notNull(),
    requestedModel: varchar("requested_model", { length: 80 }),
    modelId: varchar("model_id", { length: 120 }),
    modelName: varchar("model_name", { length: 120 }),
    /** Permissions in force when the diagnosis was requested, shown with its result. */
    sharedScopes: aiDataScope("shared_scopes").array().notNull().default(sql`'{}'`),
    /** Writing style the person asked for; it applies to the whole text. */
    voice: aiDiagnosisVoice("voice").notNull().default("balanced"),
    status: aiDiagnosisStatus("status").notNull().default("pending"),
    failureCode: aiDiagnosisFailureCode("failure_code"),
    health: jsonb("health").$type<FinancialHealth>().notNull(),
    result: jsonb("result").$type<AiDiagnosisResultRecord>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("ai_diagnoses_user_id_created_at_idx").on(table.userId, table.createdAt.desc()),
    check(
      "ai_diagnoses_status_payload_check",
      sql`(${table.status} = 'pending' AND ${table.result} IS NULL AND ${table.failureCode} IS NULL AND ${table.completedAt} IS NULL) OR (${table.status} = 'completed' AND ${table.result} IS NOT NULL AND ${table.failureCode} IS NULL AND ${table.completedAt} IS NOT NULL) OR (${table.status} = 'failed' AND ${table.result} IS NULL AND ${table.failureCode} IS NOT NULL AND ${table.completedAt} IS NOT NULL)`,
    ),
  ],
);

/** A conversation about the person's finances; `period` is the month its data context covers. */
export const aiChats = pgTable(
  "ai_chats",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 120 }).notNull(),
    period: varchar("period", { length: 7 }).notNull(),
    provider: aiProvider("provider").notNull(),
    model: varchar("model", { length: 80 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("ai_chats_user_id_updated_at_idx").on(table.userId, table.updatedAt.desc())],
);

export const aiChatMessages = pgTable(
  "ai_chat_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    chatId: uuid("chat_id")
      .notNull()
      .references(() => aiChats.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: aiChatMessageRole("role").notNull(),
    content: text("content").notNull().default(""),
    reasoning: text("reasoning"),
    status: aiChatMessageStatus("status").notNull(),
    failureCode: aiChatFailureCode("failure_code"),
    provider: aiProvider("provider"),
    modelId: varchar("model_id", { length: 120 }),
    modelName: varchar("model_name", { length: 120 }),
    sharedScopes: aiDataScope("shared_scopes").array().notNull().default(sql`'{}'`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [
    index("ai_chat_messages_chat_id_created_at_idx").on(table.chatId, table.createdAt),
    index("ai_chat_messages_user_id_created_at_idx").on(table.userId, table.createdAt),
  ],
);

export const backgroundJobCheckpoints = pgTable("background_job_checkpoints", {
  jobName: varchar("job_name", { length: 120 }).primaryKey(),
  lastCompletedDate: date("last_completed_date", { mode: "date" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const installmentAnticipations = pgTable(
  "installment_anticipations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    seriesId: uuid("series_id").notNull(),
    targetPeriod: varchar("target_period", { length: 7 }).notNull(),
    discount: numeric("discount", { precision: 12, scale: 2 }).notNull().default("0"),
    adjustmentTransactionId: uuid("adjustment_transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("installment_anticipations_user_series_idx").on(table.userId, table.seriesId),
    index("installment_anticipations_adjustment_transaction_idx").on(table.adjustmentTransactionId),
    uniqueIndex("installment_anticipations_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "installment_anticipations_series_user_id_fk",
      columns: [table.seriesId, table.userId],
      foreignColumns: [installmentSeries.id, installmentSeries.userId],
    }).onDelete("cascade"),
    check("installment_anticipations_discount_nonnegative", sql`${table.discount} >= 0`),
    check(
      "installment_anticipations_target_period_format_check",
      sql`${table.targetPeriod} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
  ],
);

export const installmentAnticipationItems = pgTable(
  "installment_anticipation_items",
  {
    anticipationId: uuid("anticipation_id")
      .notNull()
      .references(() => installmentAnticipations.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "restrict" }),
    originalPeriod: varchar("original_period", { length: 7 }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.anticipationId, table.transactionId] }),
    uniqueIndex("installment_anticipation_items_transaction_unique").on(table.transactionId),
    index("installment_anticipation_items_user_id_idx").on(table.userId),
    check(
      "installment_anticipation_items_original_period_format_check",
      sql`${table.originalPeriod} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
  ],
);

export const transactionRefunds = pgTable(
  "transaction_refunds",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    sourceTransactionId: uuid("source_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "restrict" }),
    refundTransactionId: uuid("refund_transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("transaction_refunds_source_user_idx").on(table.sourceTransactionId, table.userId),
    uniqueIndex("transaction_refunds_refund_transaction_unique").on(table.refundTransactionId),
    foreignKey({
      name: "transaction_refunds_source_transaction_user_fk",
      columns: [table.sourceTransactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "transaction_refunds_refund_transaction_user_fk",
      columns: [table.refundTransactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    check("transaction_refunds_amount_positive", sql`${table.amount} > 0`),
  ],
);

export const recurringTransactionSplits = pgTable(
  "recurring_transaction_splits",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recurringRuleId: uuid("recurring_rule_id")
      .notNull()
      .references(() => recurringTransactionRules.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("recurring_transaction_splits_user_id_idx").on(table.userId),
    index("recurring_transaction_splits_person_user_idx").on(table.personId, table.userId),
    uniqueIndex("recurring_transaction_splits_rule_person_unique").on(
      table.recurringRuleId,
      table.personId,
    ),
    foreignKey({
      name: "recurring_transaction_splits_rule_user_fk",
      columns: [table.recurringRuleId, table.userId],
      foreignColumns: [recurringTransactionRules.id, recurringTransactionRules.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "recurring_transaction_splits_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    check("recurring_transaction_splits_amount_nonzero_check", sql`${table.amount} <> 0`),
  ],
);

export const recurringTransactionOccurrences = pgTable(
  "recurring_transaction_occurrences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    recurringRuleId: uuid("recurring_rule_id")
      .notNull()
      .references(() => recurringTransactionRules.id, { onDelete: "cascade" }),
    recurringSeriesId: uuid("recurring_series_id")
      .notNull()
      .references(() => recurringTransactionSeries.id, { onDelete: "cascade" }),
    purchaseDate: date("purchase_date", { mode: "date" }).notNull(),
    dueDateRuleExcluded: boolean("due_date_rule_excluded"),
    frozenDueDate: date("frozen_due_date", { mode: "date" }),
    dueDateAdjustment: jsonb("due_date_adjustment").$type<DueDateAdjustmentDetails>(),
    isSettled: boolean("is_settled").notNull(),
    settledAmount: numeric("settled_amount", { precision: 12, scale: 2 }),
    settledDate: date("settled_date", { mode: "date" }),
    settledAllocations:
      jsonb("settled_allocations").$type<
        Array<{ personId: string; amount: string; role?: "admin" | "external" }>
      >(),
    accountId: uuid("account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    boletoPaymentDate: date("boleto_payment_date", { mode: "date" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("recurring_transaction_occurrences_user_purchase_rule_idx").on(
      table.userId,
      table.purchaseDate,
      table.recurringRuleId,
    ),
    index("recurring_transaction_occurrences_user_purchase_series_idx").on(
      table.userId,
      table.purchaseDate,
      table.recurringSeriesId,
    ),
    index("recurring_transaction_occurrences_account_id_idx").on(table.accountId),
    uniqueIndex("recurring_transaction_occurrences_series_date_unique").on(
      table.recurringSeriesId,
      table.purchaseDate,
    ),
    foreignKey({
      name: "recurring_transaction_occurrences_rule_user_fk",
      columns: [table.recurringRuleId, table.userId],
      foreignColumns: [recurringTransactionRules.id, recurringTransactionRules.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "recurring_transaction_occurrences_series_user_fk",
      columns: [table.recurringSeriesId, table.userId],
      foreignColumns: [recurringTransactionSeries.id, recurringTransactionSeries.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "recurring_transaction_occurrences_account_user_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
  ],
);

export const attachments = pgTable(
  "attachments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    fileKey: text("file_key").notNull().unique(),
    fileName: varchar("file_name", { length: 255 }).notNull(),
    fileSize: integer("file_size").notNull(),
    mimeType: varchar("mime_type", { length: 100 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("attachments_user_id_idx").on(table.userId),
    uniqueIndex("attachments_id_user_id_unique").on(table.id, table.userId),
  ],
);

export const transactionAttachments = pgTable(
  "transaction_attachments",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id")
      .notNull()
      .references(() => transactions.id, { onDelete: "cascade" }),
    attachmentId: uuid("attachment_id")
      .notNull()
      .references(() => attachments.id, { onDelete: "cascade" }),
  },
  (table) => [
    primaryKey({ columns: [table.transactionId, table.attachmentId] }),
    index("transaction_attachments_user_id_idx").on(table.userId),
    index("transaction_attachments_attachment_id_idx").on(table.attachmentId),
    foreignKey({
      name: "transaction_attachments_transaction_user_fk",
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "transaction_attachments_attachment_user_fk",
      columns: [table.attachmentId, table.userId],
      foreignColumns: [attachments.id, attachments.userId],
    }).onDelete("cascade"),
  ],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade", onUpdate: "cascade" }),
    period: varchar("period", { length: 7 }).notNull(),
    paymentStatus: invoicePaymentStatus("payment_status").notNull().default("pending"),
    paidAt: timestamp("paid_at"),
    paymentAccountId: uuid("payment_account_id").references(() => financialAccounts.id, {
      onDelete: "set null",
    }),
    closingDate: date("closing_date", { mode: "date" }),
    originalDueDate: date("original_due_date", { mode: "date" }),
    dueDateRuleExcluded: boolean("due_date_rule_excluded").notNull().default(false),
    dueDateAdjustment: jsonb("due_date_adjustment").$type<DueDateAdjustmentDetails>(),
    dueDate: date("due_date", { mode: "date" }),
    datesCustomized: boolean("dates_customized").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("invoices_user_id_period_idx").on(table.userId, table.period),
    index("invoices_card_id_period_idx").on(table.cardId, table.period),
    index("invoices_payment_account_idx").on(table.paymentAccountId),
    uniqueIndex("invoices_user_id_card_id_period_unique").on(
      table.userId,
      table.cardId,
      table.period,
    ),
    foreignKey({
      name: "invoices_card_id_user_id_cards_fk",
      columns: [table.cardId, table.userId],
      foreignColumns: [cards.id, cards.userId],
    }).onDelete("cascade"),
    check("invoices_period_format_check", sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`),
    check(
      "invoices_payment_status_metadata_check",
      sql`(
        ${table.paymentStatus} = 'pending'
        AND ${table.paidAt} IS NULL
        AND ${table.paymentAccountId} IS NULL
      ) OR (
        ${table.paymentStatus} = 'paid'
        AND ${table.paidAt} IS NOT NULL
      )`,
    ),
  ],
);

export const invoicePayments = pgTable(
  "invoice_payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    cardId: uuid("card_id")
      .notNull()
      .references(() => cards.id, { onDelete: "cascade" }),
    period: varchar("period", { length: 7 }).notNull(),
    accountId: uuid("account_id").references(() => financialAccounts.id, {
      onDelete: "restrict",
    }),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "restrict",
    }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    paidAt: date("paid_at", { mode: "date" }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("invoice_payments_user_period_created_idx").on(
      table.userId,
      table.period,
      table.createdAt.desc(),
    ),
    index("invoice_payments_user_card_period_idx").on(table.userId, table.cardId, table.period),
    index("invoice_payments_card_user_idx").on(table.cardId, table.userId),
    index("invoice_payments_account_user_idx").on(table.accountId, table.userId),
    index("invoice_payments_transaction_user_idx").on(table.transactionId, table.userId),
    uniqueIndex("invoice_payments_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "invoice_payments_card_user_fk",
      columns: [table.cardId, table.userId],
      foreignColumns: [cards.id, cards.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_payments_account_user_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "invoice_payments_transaction_user_fk",
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("restrict"),
    check(
      "invoice_payments_period_format_check",
      sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
    check("invoice_payments_amount_positive", sql`${table.amount} > 0`),
  ],
);

export const invoicePaymentAllocations = pgTable(
  "invoice_payment_allocations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    paymentId: uuid("payment_id")
      .notNull()
      .references(() => invoicePayments.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("invoice_payment_allocations_payment_idx").on(table.paymentId),
    index("invoice_payment_allocations_person_user_idx").on(table.personId, table.userId),
    uniqueIndex("invoice_payment_allocations_id_user_unique").on(table.id, table.userId),
    foreignKey({
      name: "invoice_payment_allocations_payment_user_fk",
      columns: [table.paymentId, table.userId],
      foreignColumns: [invoicePayments.id, invoicePayments.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "invoice_payment_allocations_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    check("invoice_payment_allocations_amount_positive", sql`${table.amount} > 0`),
  ],
);

export const personSettlements = pgTable(
  "person_settlements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "restrict" }),
    invoicePaymentAllocationId: uuid("invoice_payment_allocation_id").references(
      () => invoicePaymentAllocations.id,
      { onDelete: "cascade" },
    ),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    receivedAt: date("received_at", { mode: "date" }).notNull(),
    note: text("note"),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("person_settlements_user_person_received_idx").on(
      table.userId,
      table.personId,
      table.receivedAt.desc(),
      table.createdAt.desc(),
    ),
    uniqueIndex("person_settlements_invoice_allocation_unique").on(
      table.invoicePaymentAllocationId,
    ),
    foreignKey({
      name: "person_settlements_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("restrict"),
    foreignKey({
      name: "person_settlements_invoice_allocation_user_fk",
      columns: [table.invoicePaymentAllocationId, table.userId],
      foreignColumns: [invoicePaymentAllocations.id, invoicePaymentAllocations.userId],
    }).onDelete("cascade"),
    check("person_settlements_amount_positive_check", sql`${table.amount} > 0`),
    check(
      "person_settlements_note_not_blank_check",
      sql`${table.note} IS NULL OR btrim(${table.note}) <> ''`,
    ),
  ],
);

export const personReportDeliveryTrigger = pgEnum(
  "person_report_delivery_trigger",
  personReportDeliveryTriggers,
);
export const personReportDeliveryStatus = pgEnum(
  "person_report_delivery_status",
  personReportDeliveryStatuses,
);

export const personReportDeliveries = pgTable(
  "person_report_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    period: varchar("period", { length: 7 }).notNull(),
    trigger: personReportDeliveryTrigger("trigger").notNull(),
    status: personReportDeliveryStatus("status").notNull().default("pending"),
    recipientEmail: varchar("recipient_email", { length: 320 }).notNull(),
    includesSpreadsheet: boolean("includes_spreadsheet").notNull().default(false),
    attempts: integer("attempts").notNull().default(0),
    providerMessageId: varchar("provider_message_id", { length: 255 }),
    errorCode: varchar("error_code", { length: 64 }),
    scheduledFor: date("scheduled_for", { mode: "string" }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    sentAt: timestamp("sent_at"),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("person_report_deliveries_user_person_created_idx").on(
      table.userId,
      table.personId,
      table.createdAt.desc(),
    ),
    foreignKey({
      name: "person_report_deliveries_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("cascade"),
    check(
      "person_report_deliveries_period_check",
      sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
    check("person_report_deliveries_attempts_check", sql`${table.attempts} >= 0`),
    uniqueIndex("person_report_deliveries_person_scheduled_for_unique")
      .on(table.personId, table.scheduledFor)
      .where(sql`${table.scheduledFor} IS NOT NULL`),
    check(
      "person_report_deliveries_scheduled_for_check",
      sql`(${table.trigger} = 'scheduled') = (${table.scheduledFor} IS NOT NULL)`,
    ),
  ],
);

export const personReportScheduleFrequency = pgEnum(
  "person_report_schedule_frequency",
  personReportScheduleFrequencies,
);
export const personReportSchedulePeriod = pgEnum(
  "person_report_schedule_period",
  personReportSchedulePeriods,
);

export const personReportSchedules = pgTable(
  "person_report_schedules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    personId: uuid("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    enabled: boolean("enabled").notNull().default(false),
    frequency: personReportScheduleFrequency("frequency").notNull(),
    weekday: integer("weekday"),
    monthDays: integer("month_days").array().notNull().default(sql`'{}'::integer[]`),
    reportPeriod: personReportSchedulePeriod("report_period").notNull(),
    includeSpreadsheet: boolean("include_spreadsheet").notNull().default(false),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    uniqueIndex("person_report_schedules_person_id_unique").on(table.personId),
    index("person_report_schedules_enabled_idx").on(table.enabled).where(sql`${table.enabled}`),
    foreignKey({
      name: "person_report_schedules_person_user_fk",
      columns: [table.personId, table.userId],
      foreignColumns: [people.id, people.userId],
    }).onDelete("cascade"),
    check(
      "person_report_schedules_weekday_check",
      sql`${table.weekday} IS NULL OR ${table.weekday} BETWEEN 0 AND 6`,
    ),
    check(
      "person_report_schedules_rule_check",
      sql`(${table.frequency} = 'weekly' AND ${table.weekday} IS NOT NULL) OR (${table.frequency} <> 'weekly' AND cardinality(${table.monthDays}) >= 1)`,
    ),
  ],
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade", onUpdate: "cascade" }),
    period: varchar("period", { length: 7 }).notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("budgets_user_id_period_idx").on(table.userId, table.period),
    index("budgets_category_id_idx").on(table.categoryId),
    uniqueIndex("budgets_user_id_category_id_period_unique").on(
      table.userId,
      table.categoryId,
      table.period,
    ),
    foreignKey({
      name: "budgets_category_id_user_id_categories_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("cascade"),
    check("budgets_amount_positive_check", sql`${table.amount} > 0`),
    check("budgets_period_format_check", sql`${table.period} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`),
  ],
);

/**
 * Recurring budgets: a category limit repeated every month from `start_period` through the
 * inclusive `end_period` (open when null). Rules of one category never overlap; the service checks
 * it while holding a lock on the category row.
 */
export const budgetRules = pgTable(
  "budget_rules",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    categoryId: uuid("category_id")
      .notNull()
      .references(() => categories.id, { onDelete: "cascade", onUpdate: "cascade" }),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    startPeriod: varchar("start_period", { length: 7 }).notNull(),
    endPeriod: varchar("end_period", { length: 7 }),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("budget_rules_user_id_start_period_idx").on(table.userId, table.startPeriod),
    uniqueIndex("budget_rules_user_id_category_id_start_period_unique").on(
      table.userId,
      table.categoryId,
      table.startPeriod,
    ),
    foreignKey({
      name: "budget_rules_category_id_user_id_categories_fk",
      columns: [table.categoryId, table.userId],
      foreignColumns: [categories.id, categories.userId],
    }).onDelete("cascade"),
    check("budget_rules_amount_positive_check", sql`${table.amount} > 0`),
    check(
      "budget_rules_start_period_format_check",
      sql`${table.startPeriod} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$'`,
    ),
    check(
      "budget_rules_end_period_check",
      sql`${table.endPeriod} IS NULL OR (${table.endPeriod} ~ '^[1-9][0-9]{3}-(0[1-9]|1[0-2])$' AND ${table.endPeriod} >= ${table.startPeriod})`,
    ),
  ],
);

export const goalTrackingType = pgEnum("goal_tracking_type", ["manual", "account"]);
export const goalStatus = pgEnum("goal_status", ["active", "paused", "completed", "archived"]);

export const goals = pgTable(
  "goals",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    targetAmount: numeric("target_amount", { precision: 12, scale: 2 }).notNull(),
    currentAmount: numeric("current_amount", { precision: 12, scale: 2 }).notNull().default("0"),
    targetDate: date("target_date", { mode: "string" }),
    trackingType: goalTrackingType("tracking_type").notNull().default("manual"),
    accountId: uuid("account_id"),
    status: goalStatus("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("goals_user_id_status_idx").on(table.userId, table.status),
    uniqueIndex("goals_id_user_id_unique").on(table.id, table.userId),
    foreignKey({
      name: "goals_account_user_fk",
      columns: [table.accountId, table.userId],
      foreignColumns: [financialAccounts.id, financialAccounts.userId],
    }).onDelete("restrict"),
    check("goals_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("goals_target_positive_check", sql`${table.targetAmount} > 0`),
    check("goals_current_nonnegative_check", sql`${table.currentAmount} >= 0`),
    check(
      "goals_tracking_account_check",
      sql`(${table.trackingType} = 'manual' AND ${table.accountId} IS NULL) OR (${table.trackingType} = 'account' AND ${table.accountId} IS NOT NULL)`,
    ),
  ],
);

export const goalContributionKind = pgEnum("goal_contribution_kind", [
  "deposit",
  "withdrawal",
  "adjustment",
]);

export const goalContributions = pgTable(
  "goal_contributions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    goalId: uuid("goal_id").notNull(),
    kind: goalContributionKind("kind").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    date: date("date", { mode: "string" }).notNull(),
    note: varchar("note", { length: 240 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("goal_contributions_goal_id_date_idx").on(
      table.userId,
      table.goalId,
      table.date.desc(),
      table.createdAt.desc(),
    ),
    foreignKey({
      name: "goal_contributions_goal_user_fk",
      columns: [table.goalId, table.userId],
      foreignColumns: [goals.id, goals.userId],
    }).onDelete("cascade"),
    check(
      "goal_contributions_amount_sign_check",
      sql`(${table.kind} = 'deposit' AND ${table.amount} > 0) OR (${table.kind} = 'withdrawal' AND ${table.amount} < 0) OR (${table.kind} = 'adjustment' AND ${table.amount} <> 0)`,
    ),
    check(
      "goal_contributions_note_not_blank_check",
      sql`${table.note} IS NULL OR btrim(${table.note}) <> ''`,
    ),
  ],
);

export const debtEntryKind = pgEnum("debt_entry_kind", debtEntryKinds);

// Money owed outside the accounts. The balance is the original amount plus the entries.
export const debts = pgTable(
  "debts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    name: varchar("name", { length: 120 }).notNull(),
    originalAmount: numeric("original_amount", { precision: 12, scale: 2 }).notNull(),
    originalDueDate: date("original_due_date", { mode: "string" }).notNull(),
    // The spending is already counted (an unpaid card invoice): payments only move the account.
    recordedAsExpense: boolean("recorded_as_expense").notNull(),
    paymentCategoryId: uuid("payment_category_id").references(() => categories.id, {
      onDelete: "set null",
    }),
    note: varchar("note", { length: 240 }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("debts_user_id_idx").on(table.userId),
    uniqueIndex("debts_id_user_id_unique").on(table.id, table.userId),
    check("debts_name_not_blank_check", sql`btrim(${table.name}) <> ''`),
    check("debts_original_amount_positive_check", sql`${table.originalAmount} > 0`),
    check("debts_note_not_blank_check", sql`${table.note} IS NULL OR btrim(${table.note}) <> ''`),
  ],
);

export const debtAgreements = pgTable(
  "debt_agreements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    debtId: uuid("debt_id").notNull(),
    totalAmount: numeric("total_amount", { precision: 12, scale: 2 }).notNull(),
    installmentCount: integer("installment_count").notNull(),
    firstDueDate: date("first_due_date", { mode: "string" }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("debt_agreements_debt_unique").on(table.debtId),
    uniqueIndex("debt_agreements_debt_user_unique").on(table.debtId, table.userId),
    foreignKey({
      name: "debt_agreements_debt_user_fk",
      columns: [table.debtId, table.userId],
      foreignColumns: [debts.id, debts.userId],
    }).onDelete("cascade"),
    check("debt_agreements_total_positive_check", sql`${table.totalAmount} > 0`),
    check(
      "debt_agreements_installment_count_check",
      sql`${table.installmentCount} BETWEEN 1 AND 120`,
    ),
  ],
);

export const debtAgreementInstallments = pgTable(
  "debt_agreement_installments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    debtId: uuid("debt_id").notNull(),
    number: integer("number").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    dueDate: date("due_date", { mode: "string" }).notNull(),
  },
  (table) => [
    uniqueIndex("debt_agreement_installments_debt_number_unique").on(table.debtId, table.number),
    index("debt_agreement_installments_user_due_date_idx").on(table.userId, table.dueDate),
    foreignKey({
      name: "debt_agreement_installments_agreement_user_fk",
      columns: [table.debtId, table.userId],
      foreignColumns: [debtAgreements.debtId, debtAgreements.userId],
    }).onDelete("cascade"),
    check("debt_agreement_installments_number_check", sql`${table.number} BETWEEN 0 AND 120`),
    check("debt_agreement_installments_amount_positive_check", sql`${table.amount} > 0`),
  ],
);

export const debtEntries = pgTable(
  "debt_entries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    debtId: uuid("debt_id").notNull(),
    // Order of the ledger; entries are undone newest first.
    position: integer("position").notNull(),
    kind: debtEntryKind("kind").notNull(),
    amount: numeric("amount", { precision: 12, scale: 2 }).notNull(),
    entryDate: date("entry_date", { mode: "string" }).notNull(),
    installmentNumber: integer("installment_number"),
    // The account movement of a payment; deleting it removes the entry too.
    transactionId: uuid("transaction_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("debt_entries_debt_position_unique").on(table.debtId, table.position),
    uniqueIndex("debt_entries_debt_installment_unique")
      .on(table.debtId, table.installmentNumber)
      .where(sql`${table.installmentNumber} IS NOT NULL`),
    uniqueIndex("debt_entries_transaction_unique")
      .on(table.transactionId)
      .where(sql`${table.transactionId} IS NOT NULL`),
    foreignKey({
      name: "debt_entries_debt_user_fk",
      columns: [table.debtId, table.userId],
      foreignColumns: [debts.id, debts.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "debt_entries_transaction_user_fk",
      columns: [table.transactionId, table.userId],
      foreignColumns: [transactions.id, transactions.userId],
    }).onDelete("cascade"),
    check("debt_entries_amount_nonzero_check", sql`${table.amount} <> 0`),
    check(
      "debt_entries_payment_check",
      sql`(${table.kind} = 'payment' AND ${table.amount} < 0 AND ${table.transactionId} IS NOT NULL) OR (${table.kind} <> 'payment' AND ${table.transactionId} IS NULL AND ${table.installmentNumber} IS NULL)`,
    ),
  ],
);

export const notes = pgTable(
  "notes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: varchar("title", { length: 120 }).notNull(),
    kind: noteKind("kind").notNull(),
    content: text("content"),
    dueDate: date("due_date", { mode: "date" }),
    isCompleted: boolean("is_completed").notNull().default(false),
    isArchived: boolean("is_archived").notNull().default(false),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("notes_user_id_archived_updated_at_idx").on(
      table.userId,
      table.isArchived,
      table.updatedAt.desc(),
      table.id.desc(),
    ),
    index("notes_user_id_task_due_date_idx").on(
      table.userId,
      table.kind,
      table.isArchived,
      table.isCompleted,
      table.dueDate,
    ),
    uniqueIndex("notes_id_user_id_unique").on(table.id, table.userId),
    check("notes_title_not_blank_check", sql`btrim(${table.title}) <> ''`),
    check(
      "notes_content_matches_kind_check",
      sql`(${table.kind} = 'text' AND ${table.content} IS NOT NULL AND btrim(${table.content}) <> '' AND ${table.dueDate} IS NULL AND ${table.isCompleted} = false) OR (${table.kind} = 'checklist' AND ${table.content} IS NULL AND ${table.dueDate} IS NULL AND ${table.isCompleted} = false) OR (${table.kind} = 'task' AND (${table.content} IS NULL OR btrim(${table.content}) <> '') AND ${table.dueDate} IS NOT NULL)`,
    ),
    check("notes_version_positive_check", sql`${table.version} > 0`),
  ],
);

export const noteItems = pgTable(
  "note_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    noteId: uuid("note_id").notNull(),
    text: varchar("text", { length: 300 }).notNull(),
    isCompleted: boolean("is_completed").notNull().default(false),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    index("note_items_user_id_note_id_position_idx").on(table.userId, table.noteId, table.position),
    uniqueIndex("note_items_note_id_position_unique").on(table.noteId, table.position),
    foreignKey({
      name: "note_items_note_id_user_id_notes_fk",
      columns: [table.noteId, table.userId],
      foreignColumns: [notes.id, notes.userId],
    }).onDelete("cascade"),
    check("note_items_text_not_blank_check", sql`btrim(${table.text}) <> ''`),
    check("note_items_position_nonnegative_check", sql`${table.position} >= 0`),
  ],
);

export const noteAttachments = pgTable(
  "note_attachments",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    noteId: uuid("note_id").notNull(),
    attachmentId: uuid("attachment_id").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.noteId, table.attachmentId] }),
    index("note_attachments_user_id_idx").on(table.userId),
    index("note_attachments_attachment_id_idx").on(table.attachmentId),
    foreignKey({
      name: "note_attachments_note_user_fk",
      columns: [table.noteId, table.userId],
      foreignColumns: [notes.id, notes.userId],
    }).onDelete("cascade"),
    foreignKey({
      name: "note_attachments_attachment_user_fk",
      columns: [table.attachmentId, table.userId],
      foreignColumns: [attachments.id, attachments.userId],
    }).onDelete("cascade"),
  ],
);

export const userRelations = relations(user, ({ many, one }) => ({
  sessions: many(session),
  authAccounts: many(account),
  passkeys: many(passkey),
  people: many(people),
  financialAccounts: many(financialAccounts),
  cards: many(cards),
  categories: many(categories),
  recurringTransactionRules: many(recurringTransactionRules),
  recurringTransactionSeries: many(recurringTransactionSeries),
  installmentSeries: many(installmentSeries),
  transactions: many(transactions),
  invoices: many(invoices),
  budgets: many(budgets),
  budgetRules: many(budgetRules),
  attachments: many(attachments),
  transactionSplits: many(transactionSplits),
  recurringTransactionSplits: many(recurringTransactionSplits),
  personSettlements: many(personSettlements),
  notes: many(notes),
  noteItems: many(noteItems),
  deviceTokens: many(deviceTokens),
  mobilePairingCodes: many(mobilePairingCodes),
  idempotencyKeys: many(idempotencyKeys),
  inboxItems: many(inboxItems),
  inboxRules: many(inboxRules),
  dashboardPreferences: one(dashboardPreferences),
  preferences: one(userPreferences),
}));

export const dashboardPreferencesRelations = relations(dashboardPreferences, ({ one }) => ({
  user: one(user, {
    fields: [dashboardPreferences.userId],
    references: [user.id],
  }),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(user, {
    fields: [userPreferences.userId],
    references: [user.id],
  }),
  defaultAccount: one(financialAccounts, {
    fields: [userPreferences.defaultAccountId],
    references: [financialAccounts.id],
  }),
  defaultCard: one(cards, {
    fields: [userPreferences.defaultCardId],
    references: [cards.id],
  }),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const passkeyRelations = relations(passkey, ({ one }) => ({
  user: one(user, {
    fields: [passkey.userId],
    references: [user.id],
  }),
}));

export const peopleRelations = relations(people, ({ one, many }) => ({
  user: one(user, {
    fields: [people.userId],
    references: [user.id],
  }),
  transactions: many(transactions),
  recurringTransactionRules: many(recurringTransactionRules),
  transactionSplits: many(transactionSplits),
  recurringTransactionSplits: many(recurringTransactionSplits),
  personSettlements: many(personSettlements),
  inboxRules: many(inboxRules),
}));

export const financialAccountsRelations = relations(financialAccounts, ({ one, many }) => ({
  user: one(user, {
    fields: [financialAccounts.userId],
    references: [user.id],
  }),
  cards: many(cards),
  transactions: many(transactions, { relationName: "transactionAccount" }),
  sourceTransfers: many(transactions, { relationName: "sourceAccount" }),
  destinationTransfers: many(transactions, { relationName: "destinationAccount" }),
  recurringRules: many(recurringTransactionRules, { relationName: "recurringRuleAccount" }),
  recurringRuleSourceTransfers: many(recurringTransactionRules, {
    relationName: "recurringRuleSourceAccount",
  }),
  recurringRuleDestinationTransfers: many(recurringTransactionRules, {
    relationName: "recurringRuleDestinationAccount",
  }),
  paidInvoices: many(invoices),
}));

export const cardsRelations = relations(cards, ({ one, many }) => ({
  user: one(user, {
    fields: [cards.userId],
    references: [user.id],
  }),
  account: one(financialAccounts, {
    fields: [cards.accountId],
    references: [financialAccounts.id],
  }),
  transactions: many(transactions),
  recurringTransactionRules: many(recurringTransactionRules),
  invoices: many(invoices),
}));

export const categoriesRelations = relations(categories, ({ one, many }) => ({
  user: one(user, {
    fields: [categories.userId],
    references: [user.id],
  }),
  transactions: many(transactions),
  recurringTransactionRules: many(recurringTransactionRules),
  budgets: many(budgets),
  budgetRules: many(budgetRules),
  inboxRules: many(inboxRules),
}));

export const recurringTransactionRulesRelations = relations(
  recurringTransactionRules,
  ({ one, many }) => ({
    user: one(user, {
      fields: [recurringTransactionRules.userId],
      references: [user.id],
    }),
    series: one(recurringTransactionSeries, {
      fields: [recurringTransactionRules.seriesId],
      references: [recurringTransactionSeries.id],
    }),
    person: one(people, {
      fields: [recurringTransactionRules.personId],
      references: [people.id],
    }),
    account: one(financialAccounts, {
      fields: [recurringTransactionRules.accountId],
      references: [financialAccounts.id],
      relationName: "recurringRuleAccount",
    }),
    card: one(cards, {
      fields: [recurringTransactionRules.cardId],
      references: [cards.id],
    }),
    category: one(categories, {
      fields: [recurringTransactionRules.categoryId],
      references: [categories.id],
    }),
    sourceAccount: one(financialAccounts, {
      fields: [recurringTransactionRules.sourceAccountId],
      references: [financialAccounts.id],
      relationName: "recurringRuleSourceAccount",
    }),
    destinationAccount: one(financialAccounts, {
      fields: [recurringTransactionRules.destinationAccountId],
      references: [financialAccounts.id],
      relationName: "recurringRuleDestinationAccount",
    }),
    transactions: many(transactions),
    splits: many(recurringTransactionSplits),
  }),
);

export const recurringTransactionSeriesRelations = relations(
  recurringTransactionSeries,
  ({ one, many }) => ({
    user: one(user, {
      fields: [recurringTransactionSeries.userId],
      references: [user.id],
    }),
    rules: many(recurringTransactionRules),
  }),
);

export const installmentSeriesRelations = relations(installmentSeries, ({ one, many }) => ({
  user: one(user, {
    fields: [installmentSeries.userId],
    references: [user.id],
  }),
  transactions: many(transactions),
}));

export const transactionsRelations = relations(transactions, ({ one, many }) => ({
  user: one(user, {
    fields: [transactions.userId],
    references: [user.id],
  }),
  person: one(people, {
    fields: [transactions.personId],
    references: [people.id],
  }),
  account: one(financialAccounts, {
    fields: [transactions.accountId],
    references: [financialAccounts.id],
    relationName: "transactionAccount",
  }),
  card: one(cards, {
    fields: [transactions.cardId],
    references: [cards.id],
  }),
  category: one(categories, {
    fields: [transactions.categoryId],
    references: [categories.id],
  }),
  sourceAccount: one(financialAccounts, {
    fields: [transactions.sourceAccountId],
    references: [financialAccounts.id],
    relationName: "sourceAccount",
  }),
  destinationAccount: one(financialAccounts, {
    fields: [transactions.destinationAccountId],
    references: [financialAccounts.id],
    relationName: "destinationAccount",
  }),
  recurringRule: one(recurringTransactionRules, {
    fields: [transactions.recurringRuleId],
    references: [recurringTransactionRules.id],
  }),
  series: one(installmentSeries, {
    fields: [transactions.seriesId],
    references: [installmentSeries.id],
  }),
  splits: many(transactionSplits),
  attachments: many(transactionAttachments),
  inboxItems: many(inboxItems),
}));

export const deviceTokensRelations = relations(deviceTokens, ({ one, many }) => ({
  user: one(user, { fields: [deviceTokens.userId], references: [user.id] }),
  inboxItems: many(inboxItems),
}));

export const inboxItemsRelations = relations(inboxItems, ({ one }) => ({
  user: one(user, { fields: [inboxItems.userId], references: [user.id] }),
  deviceToken: one(deviceTokens, {
    fields: [inboxItems.deviceTokenId],
    references: [deviceTokens.id],
  }),
  transaction: one(transactions, {
    fields: [inboxItems.transactionId],
    references: [transactions.id],
  }),
}));

export const inboxRulesRelations = relations(inboxRules, ({ one }) => ({
  user: one(user, { fields: [inboxRules.userId], references: [user.id] }),
  category: one(categories, { fields: [inboxRules.categoryId], references: [categories.id] }),
  person: one(people, { fields: [inboxRules.personId], references: [people.id] }),
}));

export const transactionSplitsRelations = relations(transactionSplits, ({ one }) => ({
  transaction: one(transactions, {
    fields: [transactionSplits.transactionId],
    references: [transactions.id],
  }),
  person: one(people, {
    fields: [transactionSplits.personId],
    references: [people.id],
  }),
}));

export const recurringTransactionSplitsRelations = relations(
  recurringTransactionSplits,
  ({ one }) => ({
    rule: one(recurringTransactionRules, {
      fields: [recurringTransactionSplits.recurringRuleId],
      references: [recurringTransactionRules.id],
    }),
    person: one(people, {
      fields: [recurringTransactionSplits.personId],
      references: [people.id],
    }),
  }),
);

export const attachmentsRelations = relations(attachments, ({ one, many }) => ({
  user: one(user, { fields: [attachments.userId], references: [user.id] }),
  transactions: many(transactionAttachments),
  notes: many(noteAttachments),
}));

export const transactionAttachmentsRelations = relations(transactionAttachments, ({ one }) => ({
  transaction: one(transactions, {
    fields: [transactionAttachments.transactionId],
    references: [transactions.id],
  }),
  attachment: one(attachments, {
    fields: [transactionAttachments.attachmentId],
    references: [attachments.id],
  }),
}));

export const invoicesRelations = relations(invoices, ({ one }) => ({
  user: one(user, {
    fields: [invoices.userId],
    references: [user.id],
  }),
  card: one(cards, {
    fields: [invoices.cardId],
    references: [cards.id],
  }),
  paymentAccount: one(financialAccounts, {
    fields: [invoices.paymentAccountId],
    references: [financialAccounts.id],
  }),
}));

export const budgetsRelations = relations(budgets, ({ one }) => ({
  user: one(user, {
    fields: [budgets.userId],
    references: [user.id],
  }),
  category: one(categories, {
    fields: [budgets.categoryId],
    references: [categories.id],
  }),
}));

export const budgetRulesRelations = relations(budgetRules, ({ one }) => ({
  user: one(user, {
    fields: [budgetRules.userId],
    references: [user.id],
  }),
  category: one(categories, {
    fields: [budgetRules.categoryId],
    references: [categories.id],
  }),
}));

export const goalsRelations = relations(goals, ({ one }) => ({
  user: one(user, { fields: [goals.userId], references: [user.id] }),
  account: one(financialAccounts, {
    fields: [goals.accountId],
    references: [financialAccounts.id],
  }),
}));

export const notesRelations = relations(notes, ({ one, many }) => ({
  user: one(user, {
    fields: [notes.userId],
    references: [user.id],
  }),
  items: many(noteItems),
  attachments: many(noteAttachments),
}));

export const noteItemsRelations = relations(noteItems, ({ one }) => ({
  user: one(user, {
    fields: [noteItems.userId],
    references: [user.id],
  }),
  note: one(notes, {
    fields: [noteItems.noteId],
    references: [notes.id],
  }),
}));

export const noteAttachmentsRelations = relations(noteAttachments, ({ one }) => ({
  note: one(notes, {
    fields: [noteAttachments.noteId],
    references: [notes.id],
  }),
  attachment: one(attachments, {
    fields: [noteAttachments.attachmentId],
    references: [attachments.id],
  }),
}));

export type Card = typeof cards.$inferSelect;
export type RecurringTransactionRule = typeof recurringTransactionRules.$inferSelect;
export type NewRecurringTransactionRule = typeof recurringTransactionRules.$inferInsert;
export type Transaction = typeof transactions.$inferSelect;
export type NewTransaction = typeof transactions.$inferInsert;

export const settlementEvents = pgTable(
  "settlement_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    transactionId: uuid("transaction_id").references(() => transactions.id, {
      onDelete: "set null",
    }),
    recurringSeriesId: uuid("recurring_series_id").references(() => recurringTransactionSeries.id, {
      onDelete: "set null",
    }),
    occurrenceDate: date("occurrence_date", { mode: "date" }),
    action: varchar("action", { length: 16 }).notNull(),
    snapshot: jsonb("snapshot").notNull(),
    createdAt: timestamp("created_at").notNull().defaultNow(),
  },
  (table) => [
    index("settlement_events_user_target_idx").on(
      table.userId,
      table.transactionId,
      table.recurringSeriesId,
    ),
  ],
);

export const dueDateRuleVersions = pgTable(
  "due_date_rule_versions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    revision: integer("revision").notNull(),
    effectiveFrom: date("effective_from", { mode: "string" }).notNull(),
    calendar: jsonb("calendar").$type<DueDateRuleVersion["calendar"]>().notNull(),
    rules: jsonb("rules").$type<DueDateRuleVersion["rules"]>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.revision] }),
    check("due_date_rule_versions_revision_check", sql`${table.revision} > 0`),
  ],
);

export const budgetRuleSettings = pgTable(
  "budget_rule_settings",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    needsPercentage: integer("needs_percentage").notNull().default(50),
    wantsPercentage: integer("wants_percentage").notNull().default(30),
    savingsPercentage: integer("savings_percentage").notNull().default(20),
    createdAt: timestamp("created_at").notNull().defaultNow(),
    updatedAt: timestamp("updated_at")
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (table) => [
    check(
      "budget_rule_settings_needs_range_check",
      sql`${table.needsPercentage} BETWEEN 0 AND 100`,
    ),
    check(
      "budget_rule_settings_wants_range_check",
      sql`${table.wantsPercentage} BETWEEN 0 AND 100`,
    ),
    check(
      "budget_rule_settings_savings_range_check",
      sql`${table.savingsPercentage} BETWEEN 0 AND 100`,
    ),
    check(
      "budget_rule_settings_sum_check",
      sql`${table.needsPercentage} + ${table.wantsPercentage} + ${table.savingsPercentage} = 100`,
    ),
  ],
);

export type BudgetRuleSetting = typeof budgetRuleSettings.$inferSelect;
export type NewBudgetRuleSetting = typeof budgetRuleSettings.$inferInsert;

/** Updates of the AI service's vendor CLIs, made by the installation admin. */
export const aiToolEvents = pgTable(
  "ai_tool_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: aiProvider("provider").notNull(),
    action: aiToolEventAction("action").notNull(),
    /** `null` stands for the version shipped with the image. */
    fromVersion: varchar("from_version", { length: 32 }),
    toVersion: varchar("to_version", { length: 32 }),
    status: aiToolEventStatus("status").notNull(),
    failureCode: aiToolFailureCode("failure_code"),
    /** The AI service's install job, while its result is not known yet. */
    jobId: uuid("job_id").unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (table) => [index("ai_tool_events_created_at_idx").on(table.createdAt)],
);

/** Short-lived, single-use pairing codes that let a mobile app open an authenticated session. */
export const mobilePairingCodes = pgTable(
  "mobile_pairing_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    deviceName: varchar("device_name", { length: 80 }).notNull(),
    codeDigest: varchar("code_digest", { length: 64 }).notNull(),
    sessionId: uuid("session_id").references(() => session.id, { onDelete: "set null" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    consumedAt: timestamp("consumed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("mobile_pairing_codes_code_digest_unique").on(table.codeDigest),
    index("mobile_pairing_codes_user_id_created_at_idx").on(table.userId, table.createdAt),
    index("mobile_pairing_codes_session_id_idx").on(table.sessionId),
    check(
      "mobile_pairing_codes_device_name_not_blank_check",
      sql`btrim(${table.deviceName}) <> ''`,
    ),
    check("mobile_pairing_codes_expiration_check", sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const mobilePairingCodesRelations = relations(mobilePairingCodes, ({ one }) => ({
  user: one(user, { fields: [mobilePairingCodes.userId], references: [user.id] }),
  session: one(session, { fields: [mobilePairingCodes.sessionId], references: [session.id] }),
}));

/** Stored mutation responses keyed by Idempotency-Key so unstable mobile retries never duplicate writes. */
export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    scope: varchar("scope", { length: 120 }).notNull(),
    key: varchar("key", { length: 128 }).notNull(),
    requestHash: varchar("request_hash", { length: 64 }).notNull(),
    statusCode: integer("status_code").notNull(),
    responseBody: jsonb("response_body").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    uniqueIndex("idempotency_keys_user_scope_key_unique").on(table.userId, table.scope, table.key),
    index("idempotency_keys_expires_at_idx").on(table.expiresAt),
    check("idempotency_keys_key_not_blank_check", sql`btrim(${table.key}) <> ''`),
    check("idempotency_keys_expiration_check", sql`${table.expiresAt} > ${table.createdAt}`),
  ],
);

export const idempotencyKeysRelations = relations(idempotencyKeys, ({ one }) => ({
  user: one(user, { fields: [idempotencyKeys.userId], references: [user.id] }),
}));
