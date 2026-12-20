import { test, expect } from "@playwright/test";

test("페이지마다 다른 스크립트 nonce를 발급하고 유료 API와 HTML을 캐시하지 않는다", async ({
  request,
  page,
}) => {
  const nonces = new Set<string>();
  for (const route of ["/", "/", "/privacy", "/rooms?line=033"]) {
    const response = await request.get(route);
    const headers = response.headers();
    const csp = headers["content-security-policy"];
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).toContain("object-src 'none'");
    expect(headers["cache-control"]).toContain("no-store");
    expect(headers["permissions-policy"]).toContain("camera=(self)");
    expect(headers["x-frame-options"]).toBe("DENY");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    const nonce = csp.match(/'nonce-([^']+)'/)?.[1];
    expect(nonce).toBeTruthy();
    expect(await response.text()).toContain('nonce="' + nonce + '"');
    nonces.add(nonce!);
  }
  expect(nonces.size).toBe(4);
  const api = await request.get("/api/ai/capabilities");
  expect(api.headers()["cache-control"]).toContain("no-store");
  expect(api.headers()["x-content-type-options"]).toBe("nosniff");
  const errors: string[] = [];
  page.on("pageerror", (err) => errors.push(err.name));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      document.documentElement.setAttribute("data-csp-blocked", event.violatedDirective);
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "AI로 자취방 고르기" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  expect(await page.locator("html").getAttribute("data-csp-blocked")).toBeNull();
  expect(errors).toEqual([]);
});
