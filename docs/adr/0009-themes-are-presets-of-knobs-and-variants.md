# 0009 — Themes are presets of knobs and variants

Status: accepted (2026-12-09)

## Context

Each public-menu template was ~115 hand-tuned lines, mostly raw `--qm-*` tokens, and the page structure only varied through a `photoMode` flag checked across `apps/web` and token tricks (`display`, `order`, `flex-direction`). Adding a template meant code, review of an unreadable token table, and a deploy; it did not buy real differentiation.

## Decision

Three layers in `packages/ui/src/theme/`:

1. **Structure variants** per page zone (header, categories, sections, featured, dishes, nav, modal), implemented in components and selected by data.
2. **Design knobs** (~14 high-level choices). Pure functions derive every `--qm-*` token from knobs, colors and font metrics.
3. **Presets** are data: knob values + variants + fonts.

The tenant stores `{template, colors, …, knobs?, variants?}` where `template` is a preset id and `knobs`/`variants` keep only differences from the preset. The KV key name and the five legacy template names stay valid, so every stored entry keeps resolving with no KV migration.

## Consequences

- New looks are data, not code; owners can tweak any knob or variant from the admin.
- Font-dependent metrics move to the font catalog.
- Knob tables were chosen so the two production presets (`cafe`, `fast`) reproduce their previous tokens exactly; other legacy presets may shift slightly.
- A new structure still needs code (a variant), reviewed once and reusable by every preset.
