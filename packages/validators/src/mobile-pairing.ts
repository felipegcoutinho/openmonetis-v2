import { z } from "@hono/zod-openapi";
import {
  mobilePairingDeviceNameMaximumLength,
  mobilePairingStatuses,
} from "@openmonetis/domain/mobile-pairing";

export const CreateMobilePairingCodeInputSchema = z
  .object({
    deviceName: z.string().trim().min(1).max(mobilePairingDeviceNameMaximumLength),
  })
  .strict()
  .openapi("CreateMobilePairingCodeInput");

export const MobilePairingCodeParamsSchema = z
  .object({
    id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
  })
  .openapi("MobilePairingCodeParams");

export const MobileSessionParamsSchema = z
  .object({
    id: z.uuid().openapi({ param: { name: "id", in: "path" } }),
  })
  .openapi("MobileSessionParams");

export const CreatedMobilePairingCodeOutputSchema = z
  .object({
    id: z.uuid(),
    deviceName: z.string(),
    code: z.string(),
    expiresAt: z.iso.datetime(),
    createdAt: z.iso.datetime(),
  })
  .openapi("CreatedMobilePairingCode");

export const MobilePairingStatusOutputSchema = z
  .object({
    id: z.uuid(),
    deviceName: z.string(),
    status: z.enum(mobilePairingStatuses),
    expiresAt: z.iso.datetime(),
    consumedAt: z.iso.datetime().nullable(),
    createdAt: z.iso.datetime(),
  })
  .openapi("MobilePairingStatus");

export const ExchangeMobilePairingCodeInputSchema = z
  .object({
    code: z.string().trim().min(1).max(128),
    deviceName: z.string().trim().min(1).max(mobilePairingDeviceNameMaximumLength).optional(),
  })
  .strict()
  .openapi("ExchangeMobilePairingCodeInput");

export const MobileSessionUserOutputSchema = z
  .object({
    name: z.string(),
    email: z.string(),
    image: z.string().nullable(),
  })
  .openapi("MobileSessionUser");

export const ExchangeMobilePairingCodeOutputSchema = z
  .object({
    sessionToken: z.string(),
    expiresAt: z.iso.datetime(),
    user: MobileSessionUserOutputSchema,
  })
  .openapi("ExchangeMobilePairingCode");

export const MobileSessionOutputSchema = z
  .object({
    id: z.uuid(),
    deviceName: z.string(),
    userAgent: z.string().nullable(),
    createdAt: z.iso.datetime(),
    expiresAt: z.iso.datetime(),
  })
  .openapi("MobileSession");

export type CreateMobilePairingCodeInput = z.infer<typeof CreateMobilePairingCodeInputSchema>;
export type CreatedMobilePairingCodeOutput = z.infer<typeof CreatedMobilePairingCodeOutputSchema>;
export type MobilePairingStatusOutput = z.infer<typeof MobilePairingStatusOutputSchema>;
export type ExchangeMobilePairingCodeInput = z.infer<typeof ExchangeMobilePairingCodeInputSchema>;
export type ExchangeMobilePairingCodeOutput = z.infer<typeof ExchangeMobilePairingCodeOutputSchema>;
export type MobileSessionOutput = z.infer<typeof MobileSessionOutputSchema>;
