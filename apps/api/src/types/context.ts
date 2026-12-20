import type { ApiTokenPermission } from "@openmonetis/domain/api-tokens";

export type ApiVariables = {
  userId: string;
  usesApiToken?: boolean;
  apiTokenPermission?: ApiTokenPermission;
  /** Client named in an OAuth request, used only to separate the rate limits. */
  oauthClientId?: string;
  deviceTokenId: string;
  deviceTokenName: string;
  deviceTokenExpiresAt: Date;
};
