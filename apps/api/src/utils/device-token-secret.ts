import { assertProductionSecret } from "./env";

const developmentSecret = "development-device-token-secret-change-me";

/** Secret that protects the stored digest of every credential issued by this API. */
export function readDeviceTokenSecret() {
  return assertProductionSecret("DEVICE_TOKEN_SECRET", [developmentSecret]) ?? developmentSecret;
}
