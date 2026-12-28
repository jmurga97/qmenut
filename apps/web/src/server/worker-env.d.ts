declare namespace Cloudflare {
  /** Bindings available to the public-menu Worker. */
  interface Env {
    ALLOW_INDEXING?: string;
    API_WORKER?: Fetcher;
    CF_VERSION_METADATA?: WorkerVersionMetadata;
    DISABLE_EDGE_CACHE?: string;
    LOYALTY_POLL_MS?: string;
    SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT?: string;
    TEMPLATE_PREVIEW?: string;
    // Read-only here: apps/api is the only writer.
    TENANT_THEME?: Pick<KVNamespace, "get">;
  }
}
