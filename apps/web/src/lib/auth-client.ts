import { oauthProviderClient } from "@better-auth/oauth-provider/client";
import { passkeyClient } from "@better-auth/passkey/client";
import { createAuthClient } from "better-auth/react";

export const authClient = createAuthClient({
  fetchOptions: {
    credentials: "include",
  },
  // On the OAuth pages, the provider client sends the signed request of the address with the
  // sign-in, so the server can resume it.
  plugins: [passkeyClient(), oauthProviderClient()],
});
