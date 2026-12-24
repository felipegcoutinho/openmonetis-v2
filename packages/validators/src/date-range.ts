import { z } from "@hono/zod-openapi";
import {
  isSupportedDate,
  isSupportedPeriod,
  maximumSupportedDate,
  maximumSupportedPeriod,
  minimumSupportedDate,
  minimumSupportedPeriod,
} from "@openmonetis/domain/date-range";

/*
 * For inputs only. Outputs keep the plain format, so records saved before this limit are still
 * readable.
 */
export const DateInputSchema = z.iso
  .date()
  .regex(/^[1-9]\d{3}-/)
  .refine(isSupportedDate, "Date is outside the supported range")
  .openapi({ description: `From ${minimumSupportedDate} to ${maximumSupportedDate}` });

export const PeriodInputSchema = z
  .string()
  .regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/)
  .refine(isSupportedPeriod, "Period is outside the supported range")
  .openapi({ description: `From ${minimumSupportedPeriod} to ${maximumSupportedPeriod}` });
