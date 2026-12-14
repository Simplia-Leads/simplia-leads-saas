/** Tipos de `build-environment.mjs`, para `vite.config.ts` (TypeScript estricto). */
import type { Plugin } from "vite";

export declare const STAGING_MODE: "staging";
export declare const PRODUCTION_MODE: "production";
export declare const STAGING_OUT_DIR: string;
export declare const PRODUCTION_OUT_DIR: string;
export declare const STAGING_WRANGLER_CONFIG: string;
export declare const STAGING_ROBOTS_TXT: string;
export declare const STAGING_ROBOTS_META: string;
export declare const STAGING_TITLE_PREFIX: string;

export declare class BuildEnvironmentError extends Error {
    constructor(message: string);
}

export type ProductionReference = {
    supabaseHost: string;
    supabaseRef: string | null;
    anonKey: string;
};

export type BuildEnv = Record<string, string | undefined>;

export type BuiltBundle = {
    indexHtml: string;
    robotsTxt: string;
    javascript: string;
};

export declare const parseEnvFile: (text: string) => Record<string, string>;
export declare const supabaseHostOf: (raw: unknown) => string | null;
export declare const projectRefFromHost: (host: string | null) => string | null;
export declare const jwtProjectRef: (key: unknown) => string | null;
export declare const productionReferenceFrom: (env: BuildEnv) => ProductionReference;
export declare const readProductionReference: (root: string) => ProductionReference;
export declare const assertBuildEnvironment: (input: { mode: string; env: BuildEnv; production: ProductionReference }) => void;
export declare const stagingIndexHtml: (html: string) => string;
export declare const stagingAppPlugin: () => Plugin;
export declare const readBuiltBundle: (root: string, outDir: string) => BuiltBundle;
export declare const stagingBundleProblems: (
    input: BuiltBundle & { stagingHost: string | null; production: ProductionReference },
) => string[];
export declare const productionBundleProblems: (input: BuiltBundle & { production: ProductionReference }) => string[];
export declare const parseJsonc: (text: string) => unknown;
export declare const stagingAppUrlFromWrangler: (config: { routes?: unknown[] }) => string;
export declare const waitForServed: (options: {
    url: string;
    accept: (text: string) => boolean;
    fetchText: (url: string) => Promise<{ ok: boolean; text: string }>;
    sleep: (ms: number) => Promise<unknown>;
    attempts?: number;
    delayMs?: number;
}) => Promise<{ ok: boolean; text: string; error: unknown; attempts: number }>;
