# Pickup 4: choose variants and extras in the dish sheet

Status: planned 2026-12-12. Builds on [plan 1](1-public-ui.md) and the ordering redesign of 2026-12-12
(the `order` theme variant). That redesign is **uncommitted on `develop`**, together with the owner's
own uncommitted edits in `apps/web/src/features/ordering/{checkout,status}.tsx`, the web i18n
resources and `apps/admin/src/features/ordering/orders.tsx`. Build on top of all of it; revert none.

## Problem

The `+` on a dish row (`DishAction`, `apps/web/src/shared/ordering/cart.tsx`) adds the dish with no
options and no extras whenever `priceLine` accepts that, which is whenever no group is required. So:

- a dish with only optional groups or extras is added bare: the guest never sees the extras;
- a size group the owner forgot to mark required gets added at the base price without asking.

When it does open the sheet, the options sit at the bottom of the full dish modal (`DishOptions` in
`slot="extras"` of `qm-dish-modal`), under photo and description: the guest scrolls to find them.

## Rule

- `+` adds directly **only** when `dish.variantGroups.length === 0 && dish.extras.length === 0`.
- Anything else opens the dish sheet in ordering mode. Tapping the row itself opens it too (as today).

## The dish sheet in ordering mode

Only when ordering is enabled for that dish (`useCart().dishes.get(id)` is set). With ordering off the
modal stays exactly as it is today.

1. **Compact lead.** Photo, name and price stay, but the choices must be visible without scrolling on
   a 375×812 phone. Shrink the lead (smaller photo ratio or collapsed description) in ordering mode.
2. **Groups in order.** Required variant groups first, then optional groups, then extras. Each group
   header shows its name and a rule: "Obligatorio · elige 1", "Elige hasta 3", "Opcional". Required
   groups show a badge that turns into a check once satisfied.
3. **Rows.** Single choice = radio row, multiple = checkbox row; each row shows the price delta
   (`+1,50 €`, nothing when 0). Selected rows get a visible selected state, not only the native
   control. Disable rows past `maxSelect`. **No preselection**: an unchosen size must stay unchosen.
4. **Sticky footer** inside the sheet: quantity stepper + "Añadir · {total}" with the live line total
   (`priceLine(...).lineTotal`). The button is always tappable: when a required group is missing it
   scrolls that group into view and marks it (`aria-invalid`, hint in the accent colour) instead of
   adding. Valid → `cart.add(line, "modal")` and close.
5. **Theme.** Everything goes through tokens: `--qm-order-*` for shape/fill and icon-vs-word
   (fine dining = words, others = icons), and the three `modal` variants (`framed`, `bleed`, `tab`).
   No per-template branches.

## Where

| Piece                                   | File                                                                                                     |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| Direct-add rule                         | `apps/web/src/shared/ordering/cart.tsx` (`DishAction`)                                                   |
| Selection state, validation, footer     | `apps/web/src/shared/ordering/dish-options.tsx`                                                          |
| Ordering mode wiring                    | `apps/web/src/shared/public-menu/menu-dish-modal-content.tsx`                                            |
| Sticky footer slot, compact lead        | `packages/ui/src/components/organisms/qm-dish-modal/` (add an `actions` slot pinned to the sheet bottom) |
| Group header, rule, rows, invalid state | `packages/ui/src/components/molecules/qm-option-group/`                                                  |
| Labels                                  | `apps/web/src/lib/i18n/resources/*.ts` (every locale file; `es` is the source shape)                     |

Data: `PublicMenuDish.variantGroups[]` (`selectionType`, `isRequired`, `minSelect`, `maxSelect`,
`options[{ id, name, priceDelta }]`) and `extras[{ id, name, price }]`. Validation and prices stay in
`priceLine` / `validGroup` (`packages/db/src/domain/ordering.ts`); do not duplicate them.
`map-dish.ts` turns a priced variant group into the row's display `prices` columns: check it still
reads right next to the new sheet.

## Constraints

- Follow `AGENTS.md`. No new tests unless the owner asks.
- Keep the accessible names E2E relies on: `Añadir · <dish name>` on the row button, `qm-dish-modal`
  and its `qm-allergen` children (`e2e/tests/cross/ordering.spec.ts`, `menu-recovery.spec.ts`,
  `web/navigation-journey.spec.ts`, `admin/dish-relations.spec.ts`).
- Mobile: footer padded with `env(safe-area-inset-bottom)`, sheet scroll `overscroll-behavior:
  contain`, `:active` press feedback, no ungated `:hover`, inputs ≥ 16px.
- Worst case to try: 3 required groups, 12 extras, option names of 40+ characters, VES deltas
  (`+Bs. 1.234.567,89`), `maxSelect` reached, quantity 20, 320px width.

## Verify

1. `preview_start` `api` and `web`; open `http://fine.localhost:5173/es/?template=<preset>` (fine,
   cafe, fast, her, bistro). The seeded `fine` tenant has ordering on; Pepperoni/Margherita have sizes.
2. Lit component CSS is rendered by SSR: **restart the `web` server** after editing `packages/ui`
   styles or the page keeps the old stylesheet.
3. Check: a dish without options adds from `+`; one with options opens the sheet; a missing required
   group blocks adding and scrolls to it; the footer total follows choices × quantity.
4. `bun run lint`, `bun run check`, `bun run test`, `bun run build`. Do not commit; the owner decides.
