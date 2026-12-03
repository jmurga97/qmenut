import { describe, expect, test } from "bun:test";

import { DEFAULT_TENANT_COLORS, resolveTenantThemeConfig } from "./tenant-theme-config";

const template = "her";

describe("tenant colors", () => {
  test("keeps usable colors and defaults blank or missing ones", () => {
    const parsed = resolveTenantThemeConfig({ template, primary: "#123456", secondary: "  " });

    expect(parsed.primary).toBe("#123456");
    expect(parsed.secondary).toBe(DEFAULT_TENANT_COLORS.secondary);
    expect(resolveTenantThemeConfig({ template }).primary).toBe(DEFAULT_TENANT_COLORS.primary);
  });
});
