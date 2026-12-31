import { integer, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/** Direct R2 upload records owned by qmenut-api; uploadedAt is null until bytes land in R2. */
export const imageUploads = sqliteTable(
  "image_uploads",
  {
    uploadId: text("upload_id").primaryKey(),
    restaurantId: text("restaurant_id").notNull(),
    branchId: text("branch_id").notNull(),
    purpose: text("purpose", { enum: ["branchLogo", "branchPhoto", "categoryImage", "dishImage"] }).notNull(),
    idempotencyKey: text("idempotency_key"),
    objectKey: text("object_key"),
    publicUrl: text("public_url"),
    contentType: text("content_type"),
    sizeBytes: integer("size_bytes"),
    uploadedAt: integer("uploaded_at"),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [uniqueIndex("ux_image_uploads_restaurant_idempotency").on(table.restaurantId, table.idempotencyKey)],
);

/** Accepted form writes, committed in the same batch as their domain changes. */
export const adminSaveOperations = sqliteTable("admin_save_operations", {
  id: text("id").primaryKey(),
  restaurantId: text("restaurant_id").notNull(),
  fingerprint: text("fingerprint").notNull(),
  entityId: text("entity_id").notNull(),
  createdAt: integer("created_at").notNull(),
});
