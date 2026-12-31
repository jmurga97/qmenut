# Direct R2 image uploads and Cloudflare Image Transformations

`qmenut-api` owns image uploads directly against its own R2 bucket (`MEDIA_BUCKET`), and
`apps/web` delivers resized, format-negotiated variants on the fly through Cloudflare Image
Transformations (`/cdn-cgi/image/...`).

Uploading happens synchronously before a form save:

1. The admin reserves an upload (`admin.images.createUpload`) with an `idempotencyKey`.
2. The browser streams bytes directly to `PUT /api/images/upload/:uploadId` on `qmenut-api`,
   which checks session auth, role permissions, size (≤ 25 MiB), and JPEG/PNG/WebP magic bytes
   before writing the object to R2 with immutable cache headers.
3. The form save confirms the object exists (`MEDIA_BUCKET.head`) and writes the canonical R2
   URL directly to D1 in the same atomic batch, immediately bumping the public cache version.

Public reads (`packages/db/src/domain/image-transforms.ts`) rewrite canonical HTTPS media URLs
into responsive `/cdn-cgi/image/width=<w>,fit=scale-down,format=auto,quality=80/<key>`
candidates (`160`, `430`, `860`) and a `48×48` favicon transform. Locally, `qmenut-api` serves
objects straight from local Wrangler R2 at `GET /media/*` with no remote bucket dependency.

Supersedes ADR 0001 (separate shared image processing via `ming-image-worker`, staging bucket,
`image_variants` / `image_assignments` tables, and minute-cron publication), now deleted.

## Considered Options

- **Keep `ming-image-worker` (shared multi-product pipeline)**: rejected; required a second
  Worker, staging R2 bucket, R2 event notification, queue, CORS policy, extra D1 tables
  (`image_variants`, `image_assignments`), and minute-cron publication delay, and coupled every
  standalone deployment to shared Ming infrastructure.
- **Cloudflare Images (managed storage product)**: rejected; adds per-image storage billing
  and an extra API token when R2 + zone-level `/cdn-cgi/image` Transformations already keep
  originals in the same Cloudflare account.

## Consequences

- Zero publication delay: images are live as soon as the admin save completes.
- Local dev and E2E are completely isolated from production R2.
- Every standalone deployment needs **Cloudflare Image Transformations** enabled on the zone
  hosting `MEDIA_PUBLIC_URL`.
