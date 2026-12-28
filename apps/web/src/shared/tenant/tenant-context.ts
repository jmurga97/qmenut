import type { QmTenantThemeConfig } from "@qmenut/ui/theme/tenant-theme-config";

export interface TenantContext {
  allowIndexing: boolean;
  host: string;
  loyaltyPollMs?: number;
  templatePreview: boolean;
  theme: QmTenantThemeConfig;
  fontStyles: Array<{ children: string; id: string; type: "text/css" }>;
}
