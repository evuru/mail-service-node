import path from 'path';
import type { Router } from 'express';

/**
 * Extension point for private builds. The open-source app runs without any.
 * KORSEND_EXTENSIONS is a comma-separated list of module paths; each module
 * exports register(ctx) and can add v2 routes and background jobs. Kornekt's
 * paid features (bulk messaging and marketing) plug in here from a private
 * package, so they never need to be in this repository.
 */
export interface ExtensionContext {
  /** Mount app-scoped routes here. Auth, app selection and permissions already ran. */
  v2: Router;
}

export interface KorSendExtension {
  name: string;
  register(ctx: ExtensionContext): void | Promise<void>;
}

let loaded: KorSendExtension[] | null = null;

export function loadExtensions(): KorSendExtension[] {
  if (loaded) return loaded;
  loaded = [];
  for (const raw of (process.env.KORSEND_EXTENSIONS || '').split(',').map((s) => s.trim()).filter(Boolean)) {
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const mod = require(path.resolve(raw));
      const ext: KorSendExtension = mod.default ?? mod.extension ?? mod;
      if (typeof ext?.register !== 'function') throw new Error('it does not export register()');
      loaded.push(ext);
      console.log(`[extensions] loaded ${ext.name ?? raw}`);
    } catch (err) {
      console.error(`[extensions] could not load ${raw}:`, (err as Error).message);
    }
  }
  return loaded;
}

/** For tests: register an extension object directly. */
export function addExtension(ext: KorSendExtension): void {
  loadExtensions().push(ext);
}
