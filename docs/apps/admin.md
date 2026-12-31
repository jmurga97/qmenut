# Admin dashboard

`apps/admin` is the restaurant owner's dashboard. Owners and staff use it to manage the
menu, promotions, pickup orders, the branch, languages and translations, the theme, QR
codes and printable menus, loyalty and club, reservations, notifications, analytics,
users, and billing.

This page is partial. It states the purpose, the structure, and the key files, but does
not yet contain a full walkthrough.

## Status

Complete. The application is a React 19 and Vite SPA that uses file-based TanStack Router,
TanStack Query, react-hook-form, Zustand, and Tailwind v4. It is deployed as a
static-asset Worker with an SPA fallback, configured in `apps/admin/wrangler.jsonc`. It
calls the API over tRPC at `/trpc` with session cookies, using
`credentials: "include"`. The development port is 5174.

## Structure

- Routes, in `apps/admin/src/app/routes/`. `login.tsx`, `select-restaurant.tsx`, and
  `alta.$token.tsx` (public restaurant intake), then `_auth.tsx`, which is the
  authentication guard and the shell, and one `_auth.*` route per feature: `index`,
  `analytics`, `menu.*` (categories, dishes, extras, promotions, print/QR), `pedidos.*`,
  `branch.*`, `languages.*`, `theme`, `loyalty.*` (venue operations, club, program,
  insights), `reservations.*`, `notifications`, `billing`, and `users`.
  `route-tree.gen.ts` is generated; do not edit it by hand.
- Features, in `apps/admin/src/features/<domain>/`. Each feature contains `pages/`, a
  controller hook, `api.ts` for tRPC calls, `mappers.ts`, and `types.ts`.
- Stores, in `apps/admin/src/app/store/`. `branch-store.ts`, `shell-store.ts`, and
  `theme-store.ts`, all built with Zustand.
- Shared code, in `apps/admin/src/shared/`. Form adapters, such as
  `components/forms/form-color-input.tsx`, and UI primitives.
- Auth client, in `apps/admin/src/lib/auth-client.ts`. See [Auth](../domains/auth.md).

## Visual rules

- Spacing: `--admin-gutter` (24px, 16px on phones) is the padding of every card and the gap
  between cards in both directions. Everything else uses `--ming-space-*`; no raw values.
- Cards: one border per group. Separate content inside a card with a hairline, not another box.
  Rows in `.admin-list` run edge to edge and their text lines up with the card title.
- Titles: a plain `h2` in a page is the card title (18px, 500). Labels above it use `ming-eyebrow`.
- Shared controls: `.admin-tabs` for tabs, `SegmentedToggle` / `.admin-segmented` to pick one of a
  few, `Button iconOnly` for icon buttons. Do not restyle a library component in a feature.
- Links are underlined by default. Buttons hug their label unless they are the only print action.
- Icons: Lucide, the set the component library ships. Row menus use the ellipsis icon with an
  `ariaLabel` that names the row.

## Key files

| Concern                         | Path                                                 |
| ------------------------------- | ---------------------------------------------------- |
| Application entry and providers | `apps/admin/src/app/main.tsx`, `providers.tsx`       |
| Authentication guard and shell  | `apps/admin/src/app/routes/_auth.tsx`                |
| Generated route tree            | `apps/admin/src/app/route-tree.gen.ts` (do not edit) |
| Feature directories             | `apps/admin/src/features/*`                          |
| Zustand stores                  | `apps/admin/src/app/store/*`                         |
| Auth client                     | `apps/admin/src/lib/auth-client.ts`                  |
| Worker configuration            | `apps/admin/wrangler.jsonc`                          |

## Limitations

- Each feature follows the same shape: pages, a controller hook, `api.ts`, `mappers.ts`,
  and `types.ts`. Follow it when you add a feature.
- The admin application never sends a restaurant ID. The tenant is derived on the server
  from the session. See [Multi-tenancy](../domains/multi-tenancy.md).
