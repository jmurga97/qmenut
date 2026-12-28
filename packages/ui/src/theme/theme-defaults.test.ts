import { describe, expect, test } from "bun:test";
import { formatHex, interpolate, parse, wcagContrast } from "culori";

import { buildQmThemeVars } from "./apply-theme";
import { PRESETS, QM_KNOB_VALUES, QM_VARIANT_VALUES } from "./presets";
import { DEFAULT_TENANT_COLORS, resolveTenantThemeConfig } from "./tenant-theme-config";

import type { QmKnobs, QmTemplateName, QmVariants } from "./presets";

const template = "her";

describe("tenant colors", () => {
  test("keeps usable colors and defaults blank or missing ones", () => {
    const parsed = resolveTenantThemeConfig({ template, primary: "#123456", secondary: "  " });

    expect(parsed.primary).toBe("#123456");
    expect(parsed.secondary).toBe(DEFAULT_TENANT_COLORS.secondary);
    expect(resolveTenantThemeConfig({ template }).primary).toBe(DEFAULT_TENANT_COLORS.primary);
  });

  test("stores only knob and variant overrides that differ from the preset", () => {
    const parsed = resolveTenantThemeConfig({
      template: "cafe",
      knobs: { density: "regular", corners: "square", bogus: "x" },
      variants: { dishes: "grid", nav: "signal" },
    });

    expect(parsed.knobs).toEqual({ corners: "square" });
    expect(parsed.variants).toEqual({ dishes: "grid" });
  });
});

/** Resolves the engine's nested `color-mix(in oklab, A p%, B)` strings the way the browser does. */
function resolveColor(css: string): string {
  const prefix = "color-mix(in oklab, ";
  if (!css.startsWith(prefix)) return formatHex(parse(css))!;

  const body = css.slice(prefix.length, -1);
  let depth = 0;
  let cut = 0;
  for (; cut < body.length; cut++) {
    if (body[cut] === "(") depth++;
    if (body[cut] === ")") depth--;
    if (depth === 0 && body[cut] === "%" && body[cut + 1] === ",") break;
  }
  const left = body.slice(0, cut);
  const space = left.lastIndexOf(" ");
  const from = resolveColor(left.slice(0, space));
  const to = resolveColor(body.slice(cut + 2).trim());
  const weight = Number(left.slice(space + 1)) / 100;
  return formatHex(interpolate([to, from], "oklab")(weight));
}

/** [text, surface, minimum ratio]: small text sits on the page or a card (AA); on-colors paint
 *  large text and UI such as the hero name and buttons (AA large). */
const CONTRAST_PAIRS = [
  ...["--qm-ink", "--qm-muted", "--qm-price", "--qm-emph-ink", "--qm-accent-ink"].flatMap((text) => [
    [text, "--qm-bg", 4.5] as const,
    [text, "--qm-card", 4.5] as const,
  ]),
  ["--qm-on-primary", "--qm-primary", 3],
  ["--qm-on-secondary", "--qm-secondary", 3],
] as const;
const BRANDS = [
  ["#8FA9BA", "#102A43"],
  ["#FECF02", "#000101"],
  [DEFAULT_TENANT_COLORS.primary, DEFAULT_TENANT_COLORS.secondary],
  ["#F2F2F2", "#FFFFFF"],
  ["#000000", "#000000"],
  ["#808080", "#7F7F7F"],
  ["#C6FF00", "#00E5FF"],
  ["#1E88E5", "#8E24AA"],
] as const;

/** Small deterministic PRNG so failures reproduce. */
function random(start: number) {
  let seed = start;
  return <T>(values: readonly T[]): T => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return values[Math.floor((seed / 2_147_483_648) * values.length)];
  };
}

function checkDerivation(theme: {
  template: QmTemplateName;
  primary: string;
  secondary: string;
  knobs?: QmKnobs;
  variants?: QmVariants;
}): string[] {
  const vars = buildQmThemeVars(theme);
  const color = (token: string) => resolveColor(vars[token]);
  const failures: string[] = [];
  for (const [text, surface, min] of CONTRAST_PAIRS) {
    const ratio = wcagContrast(color(text), color(surface));
    if (ratio < min) failures.push(`${text} on ${surface}: ${ratio.toFixed(2)}`);
  }
  for (const [token, value] of Object.entries(vars)) {
    if (token.startsWith("--qm-text-") && Number(value.replace("px", "")) < 10) failures.push(`${token} = ${value}`);
  }
  for (const token of ["--qm-touch-min", "--qm-nav-height"]) {
    if (Number(vars[token].replace("px", "")) < 44) failures.push(`${token} = ${vars[token]}`);
  }
  return failures;
}

describe("theme derivation", () => {
  test("every preset meets AA text contrast and size floors for any brand colors", () => {
    const failures = Object.keys(PRESETS).flatMap((name) =>
      BRANDS.flatMap(([primary, secondary]) =>
        checkDerivation({ template: name as QmTemplateName, primary, secondary }).map(
          (failure) => `${name} ${primary}/${secondary}: ${failure}`,
        ),
      ),
    );
    expect(failures).toEqual([]);
  });

  test("random knob and variant combinations keep the same floors", () => {
    const pick = random(97);
    const failures: string[] = [];
    for (let run = 0; run < 300; run++) {
      const knobs = Object.fromEntries(
        Object.entries(QM_KNOB_VALUES).map(([knob, values]) => [knob, pick(values)]),
      ) as QmKnobs;
      const variants = Object.fromEntries(
        Object.entries(QM_VARIANT_VALUES).map(([zone, values]) => [zone, pick(values)]),
      ) as QmVariants;
      const [primary, secondary] = pick(BRANDS);
      const theme = { template: pick(Object.keys(PRESETS)) as QmTemplateName, primary, secondary, knobs, variants };
      failures.push(...checkDerivation(theme).map((failure) => `${JSON.stringify(theme)}: ${failure}`));
    }
    expect(failures).toEqual([]);
  });
});
