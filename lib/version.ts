import pkg from '@/package.json';

/** Strict SemVer 2.0.0 pattern (major.minor.patch with optional pre-release/build). */
export const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

/** Canonical application and CLI SemVer version sourced from root `package.json`. */
export const APP_VERSION: string = pkg.version;

/** Prefixed display tag (e.g. `v0.2.0`). */
export const APP_VERSION_TAG = `v${APP_VERSION}`;

/** Standardized HTTP User-Agent string for outbound benchmark and RSS fetchers. */
export const APP_USER_AGENT = `FreeBench/${APP_VERSION}`;
