import type { HttpClient } from '../../core/http.ts';

/** Base for every resource. Plug-ins can extend it too. */
export abstract class Resource {
  protected readonly http: HttpClient;
  constructor(http: HttpClient) { this.http = http; }
}

export const enc = encodeURIComponent;
