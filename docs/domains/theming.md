# Theming

A branch picks a **preset** (`fine`, `her`, `fast`, `cafe`, `tapas`, `bistro`, `mercado`, `nordico`; default `her`; `qmenut` is the fixed Basic-plan look) and two brand colors, plus optional tagline, fonts, photo flags and **overrides**: design knobs and per-zone structure variants. The engine derives a legible palette and the full `--qm-*` CSS contract, rendered server-side so there is no flash. Design rationale: [ADR 0009](../adr/0009-themes-are-presets-of-knobs-and-variants.md).

```mermaid
flowchart LR
  ed["Admin theme editor<br/>preset · colors · Personalizar"] -->|admin.theme.save| api
  api["theme.router.ts<br/>theme.write · resolveBranchHost"] --> put["putTheme<br/>resolveTenantThemeConfig"]
  put --> kv[("TENANT_THEME[host]<br/>choices + overrides that differ")]
  put --> v[bump content version]
  kv -->|getTenantContext| ssr[web SSR]
  ssr --> design["resolveQmDesign<br/>preset ⊕ overrides"]
  design --> vars["buildQmThemeVars<br/>--qm-* on the page"]
  design --> layout["variants → layout attrs<br/>header · featured · dishes"]
  vars --> lit[Lit components inherit via cascade + shadow DOM]
  layout --> lit
```

## Three layers

| Layer        | What                                                                                                                                                                     | Where                                                                            |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| **Variants** | Structure per page zone: `header`, `categories`, `sections`, `featured`, `dishes`, `nav`, `modal`.                                                                       | `QM_VARIANT_VALUES`; components' `layout` attribute; web reads `design.variants` |
| **Knobs**    | 14 design decisions (`density`, `corners`, `elevation`, `rules`, `paper`, `color`, `typeSize`, `caps`, `weight`, `photoSize`, `badges`, `highlight`, `bars`, `numbers`). | `QM_KNOB_VALUES`; tables + functions in `apply-theme.ts`                         |
| **Preset**   | Data: label, fonts, one value per knob and variant (~12 lines).                                                                                                          | `PRESETS` in `presets.ts`                                                        |

A new preset is a new entry in `PRESETS` plus an i18n label in the admin (`THEME_OPTIONS`) and the web featured badge (falls back to the generic one). A new knob value or variant needs code: the derivation table or the component layout.

## Engine (`packages/ui/src/theme/`)

| File                     | Does                                                                                                                                               |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `presets.ts`             | `QM_KNOB_VALUES`, `QM_VARIANT_VALUES`, `PRESETS`.                                                                                                  |
| `tenant-theme-config.ts` | Schemas (API, admin form, preview messages), `resolveTenantThemeConfig` (KV → choices), `resolveQmDesign` (choices → knobs/variants/fonts/colors). |
| `apply-theme.ts`         | `buildQmThemeVars(input)` (pure) derives every `--qm-*` token from the design; `getQmPhotoMetrics` for image `sizes`.                              |
| `color-engine.ts`        | `deriveQmTheme({ primary, secondary, paper, color })` → `bg`, `card`, `ink`, `muted`, `hairline`, `tint`, `emph`, `price`, `accent` and on-colors. |
| `font-catalog.ts`        | Allowed fonts, stacks and per-heading-font display metrics.                                                                                        |
| `tokens.ts`              | Typed CSS-variable contract.                                                                                                                       |

Primitives:

- `mix(a, pct, b)` emits `color-mix(in oklab, …)`. The **browser** mixes, so values cascade into shadow DOM.
- `clampChroma(hex, cap)` caps OKLCH chroma by the `color` knob so loud brand colors stay readable.
- Small-text tokens (`muted`, `price`/`emph-ink`, `accent-ink`) move toward ink only when the brand would miss WCAG AA on the page or a card; `onColor` picks white or dark ink by contrast. `cta` (primary-button fill) is the primary unless it is greyish and under 3:1 on the page, then it is darkened toward ink until it reaches 3:1.
- `theme-defaults.test.ts` checks AA text contrast, the 10px text floor and 44px touch targets over every preset and random knob/variant combinations.

> Colors are `color-mix()` / `oklch()` strings, never hex. Don't resolve them in code that expects hex.

## Rules

- KV stores only the tenant's **choices** under the legacy key names (`template` holds the preset id) plus `plan`, and only the knob/variant overrides that differ from the preset. Tuning `presets.ts` reaches every tenant that did not override that value; `resolveTenantThemeConfig` ignores preset fields left in older full-snapshot entries and invalid overrides.
- The web resolves one design (`resolveQmDesign`) per page and passes it down; never branch on the preset name for layout.
- Changing preset in the admin clears the overrides. "Restablecer plantilla" clears them too.
- `getCachedTenantContext` reuses the theme across client navigations, never across SSR requests.
- A branch without `customDomain` has nowhere to store a theme (`PRECONDITION_FAILED`).

## Dev template switcher

`?template=<preset>` (dev only) overrides the tenant's preset; the keyboard shortcut cycles through `PRESETS`. The five original presets have seeds at `apps/api/seed/tenant-theme/*.localhost.json`, and `e2e/tests/web/templates.spec.ts` snapshots them.

## Key files

| Concern          | Path                                                                                                                                    |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Engine           | `packages/ui/src/theme/`                                                                                                                |
| Web read / apply | `apps/web/src/server/tenant-theme.ts`, `app/routes/__root.tsx`, `shared/components/public-page-shell.tsx`, `shared/lib/photo-layout.ts` |
| Admin editor     | `apps/admin/src/features/theme/`                                                                                                        |
| API              | `apps/api/src/modules/theme/theme.router.ts`, `apps/api/src/lib/theme/tenant-theme-store.ts`                                            |
