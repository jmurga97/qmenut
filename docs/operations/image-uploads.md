# Image uploads

Qmenut handles image uploads directly inside `qmenut-api` using a Cloudflare R2 bucket
(`MEDIA_BUCKET` → `qmenut-media`) and delivers resized, format-negotiated variants on
the fly through Cloudflare Image Transformations (`/cdn-cgi/image`). There is no
external image worker, staging bucket, processing queue, or outbox cron.

```mermaid
sequenceDiagram
  participant B as Admin browser
  participant A as qmenut-api
  participant R as R2 (qmenut-media)
  B->>A: admin.images.createUpload (purpose, branch, idempotencyKey)
  A-->>B: uploadId, publicUrl, PUT /api/images/upload/:uploadId
  B->>A: PUT /api/images/upload/:uploadId (session cookie + image bytes)
  A->>R: MEDIA_BUCKET.put(objectKey, bytes, immutable cache)
  A-->>B: 200 { uploadId, url }
  B->>A: save form (uploadId) — atomic, synchronous
  A->>R: MEDIA_BUCKET.head(objectKey)
  A->>A: write canonical URL in D1 + bump public cache version
```

Basic can upload a branch logo and one header cover photo. Business allows dish and
category photos and additional branch photos. Downgrades keep stored images available
for a future upgrade.

## Durable records

| Table                   | Responsibility                                                                                      |
| ----------------------- | --------------------------------------------------------------------------------------------------- |
| `image_uploads`         | `uploadId`, restaurant, branch, purpose, idempotency key, R2 `objectKey`, `publicUrl`, `uploadedAt` |
| `admin_save_operations` | Idempotent form saves committed in the same D1 batch as domain changes                              |

## Upload and save sequence

1. The browser reserves uploads through `admin.images.createUpload`. The API checks
   tenant permissions, branch ownership, and plan entitlements (`menu.images`), then
   stores an `image_uploads` row with an R2 key scoped by tenant/branch/purpose and
   returns the upload endpoint (`PUT /api/images/upload/:uploadId`). Repeating the call
   with the same `idempotencyKey` returns the same reservation and skips re-uploading if
   already received.
2. The editor transfers files before saving, with at most three concurrent `PUT`
   requests using `XMLHttpRequest` (`withCredentials = true`) for real byte-weighted
   progress. `qmenut-api` authenticates the session cookie, checks permissions,
   verifies `Content-Type`, size (≤ 25 MiB), and JPEG/PNG/WebP magic bytes, writes the
   object straight to `MEDIA_BUCKET` with `public, max-age=31536000, immutable`, and
   sets `uploadedAt`.
3. The form submits upload references (`imageChange` / `imageChanges`). `qmenut-api`
   verifies ownership in `image_uploads`, confirms the object exists in R2 via
   `MEDIA_BUCKET.head(objectKey)`, and writes the canonical URL directly to the branch,
   gallery, category, or dish row in D1 in the same batch. Public cache invalidation
   runs immediately afterward, so images are live as soon as the save completes.

Existing external URLs are accepted only when unchanged from the stored domain record.

## Responsive delivery (`/cdn-cgi/image`)

Canonical URLs stored in D1 point to the original object in R2 (`${MEDIA_PUBLIC_URL}/...`).
When building the public menu (`packages/db/src/domain/image-transforms.ts`), any HTTPS
URL on `MEDIA_PUBLIC_URL` (or legacy `https://media.qmenut.app`) receives responsive
`srcSet` candidates via Cloudflare Image Transformations:

- Responsive widths: `160`, `430`, `860` (`width=<w>,fit=scale-down,format=auto,quality=80`)
- Branch favicon (`/favicon.ico`): `width=48,height=48,fit=cover,format=auto`

In local dev and E2E, `MEDIA_PUBLIC_URL` is `http://localhost:8787/media` and
`qmenut-api` serves objects from local Wrangler R2 at `GET /media/*` without rewriting
to `/cdn-cgi/image`.

## Provisioning

1. Create the R2 bucket: `bun run --cwd apps/api wrangler r2 bucket create qmenut-media`.
2. Attach a custom public domain (e.g. `media.qmenut.app`) to the bucket and set
   `MEDIA_PUBLIC_URL` in `apps/api/wrangler.jsonc` (`env.production.vars`).
3. Enable **Cloudflare Image Transformations** on the zone hosting that domain so
   `/cdn-cgi/image/...` serves resized WebP/AVIF variants.
