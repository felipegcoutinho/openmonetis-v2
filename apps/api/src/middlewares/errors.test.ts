import assert from "node:assert/strict";
import test from "node:test";
import { OpenAPIHono, z } from "@hono/zod-openapi";
import { errorHandler } from "./errors";

function createApp() {
  const app = new OpenAPIHono();
  app.openapi(
    {
      method: "post",
      path: "/api/items",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: z.object({ name: z.string() }) } },
        },
      },
      responses: { 200: { description: "Created" } },
    },
    (context) => context.json({ name: context.req.valid("json").name }, 200),
  );
  app.get("/api/fail", () => {
    throw new Error("database password in stack");
  });
  app.onError(errorHandler);
  return app;
}

test("malformed JSON is a client error, not an internal failure", async () => {
  const app = createApp();
  for (const body of ["", "{"]) {
    const response = await app.request("/api/items", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    assert.equal(response.status, 400);
    assert.deepEqual(await response.json(), {
      error: true,
      message: "Invalid request",
      code: "invalid_request",
    });
  }
});

test("unexpected errors stay generic 500 responses", async () => {
  const original = console.error;
  console.error = () => {};
  try {
    const response = await createApp().request("/api/fail");
    assert.equal(response.status, 500);
    assert.equal((await response.json()).code, "internal_server_error");
  } finally {
    console.error = original;
  }
});
