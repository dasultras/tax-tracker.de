import { expect, test } from "bun:test";
import { NextRequest } from "next/server";

test("redirects the homepage to the app unless PUBLIC_HOMEPAGE is set", async () => {
  delete process.env.PUBLIC_HOMEPAGE;
  const { proxy } = await import("./proxy");

  const response = proxy(new NextRequest("http://localhost:3000/"));

  expect(response.status).toBe(307);
  expect(response.headers.get("location")).toBe("http://localhost:3000/app");
});
