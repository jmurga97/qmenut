import "react";

declare module "react" {
  interface CSSProperties {
    // eslint-disable-next-line typescript/consistent-indexed-object-style -- an augmentation has to stay an interface.
    [variable: `--${string}`]: string | number | undefined;
  }
}
