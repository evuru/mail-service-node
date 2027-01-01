/**
 * Versions in one place.
 *
 * The SDK's major version follows the API's major version: @kornekt/send 2.x talks to
 * API v2 (the `KorSend` client), and carries a frozen client for API v1 (`korSend.v1`).
 * Minor and patch releases add methods and fix bugs without breaking calls.
 */
export const SDK_VERSION = '2.0.0-beta.1';

/** The API versions this SDK can talk to. `v1` is frozen: it never changes. */
export const API_VERSIONS = ['v1', 'v2'] as const;
export type ApiVersion = typeof API_VERSIONS[number];

/** The API version `new KorSend()` talks to. */
export const CURRENT_API_VERSION: ApiVersion = 'v2';

/** Default host. Override with `baseUrl` or the KOR_SEND_BASE_URL environment variable. */
export const DEFAULT_BASE_URL = 'https://send.kornekt.com';
