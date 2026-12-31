import type { ImageContentType, ImagePurpose } from "./image-input.schema";

export const MAX_IMAGE_BYTES = 25 * 1024 * 1024;

const EXTENSION_BY_CONTENT_TYPE: Record<ImageContentType, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

// Magic byte signatures (decimal to stay compatible with both Prettier and unicorn/number-literal-case).
const JPEG_SIGNATURE = [255, 216, 255] as const; // FF D8 FF
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10] as const; // 89 50 4E 47 0D 0A 1A 0A
const WEBP_RIFF = [82, 73, 70, 70] as const; // "RIFF"
const WEBP_FOURCC = [87, 69, 66, 80] as const; // "WEBP"

export function buildUploadObjectKey(input: {
  branchId: string;
  contentType: ImageContentType;
  purpose: ImagePurpose;
  restaurantId: string;
  uploadId: string;
}): string {
  const extension = EXTENSION_BY_CONTENT_TYPE[input.contentType];
  return `qmenut/${input.restaurantId}/${input.branchId}/${input.purpose}/${input.uploadId}.${extension}`;
}

export function buildPublicMediaUrl({ mediaPublicUrl, objectKey }: { mediaPublicUrl: string; objectKey: string }) {
  return `${mediaPublicUrl.replace(/\/+$/, "")}/${objectKey}`;
}

export function buildUploadEndpointUrl({ apiBaseUrl, uploadId }: { apiBaseUrl: string; uploadId: string }) {
  return `${apiBaseUrl.replace(/\/+$/, "")}/api/images/upload/${uploadId}`;
}

function hasBytesAt({
  bytes,
  expected,
  offset,
}: {
  bytes: Uint8Array;
  expected: readonly number[];
  offset: number;
}): boolean {
  return (
    bytes.byteLength >= offset + expected.length && expected.every((byte, index) => bytes[offset + index] === byte)
  );
}

export function matchesImageMagicBytes({
  bytes,
  contentType,
}: {
  bytes: Uint8Array;
  contentType: ImageContentType;
}): boolean {
  switch (contentType) {
    case "image/jpeg":
      return hasBytesAt({ bytes, expected: JPEG_SIGNATURE, offset: 0 });
    case "image/png":
      return hasBytesAt({ bytes, expected: PNG_SIGNATURE, offset: 0 });
    case "image/webp":
      return (
        hasBytesAt({ bytes, expected: WEBP_RIFF, offset: 0 }) && hasBytesAt({ bytes, expected: WEBP_FOURCC, offset: 8 })
      );
  }
}
