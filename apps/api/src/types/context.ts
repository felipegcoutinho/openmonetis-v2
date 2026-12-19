import type { ApiTokenPermission } from "@openmonetis/domain/api-tokens";

export type ApiVariables = {
  userId: string;
  usesApiToken?: boolean;
  apiTokenPermission?: ApiTokenPermission;
  deviceTokenId: string;
  deviceTokenName: string;
  deviceTokenExpiresAt: Date;
};
