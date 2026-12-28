export function getRobotsMetaContent(allowIndexing: boolean): string {
  return allowIndexing ? "index,follow,max-image-preview:large" : "noindex,nofollow";
}
