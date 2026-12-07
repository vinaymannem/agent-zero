import { promises as fs } from "node:fs";
import path from "node:path";
import { Redis } from "@upstash/redis";

/**
 * Tiny JSON key-value store: Upstash Redis on Vercel (env vars from the Vercel ↔
 * Upstash integration), or .data/kv.json locally when those vars aren't set.
 */
export type KV = {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
};

export class KvNotConfigured extends Error {}

const FILE = path.join(process.cwd(), ".data", "kv.json");

export function getKv(): KV {
  const url = process.env.KV_REST_API_URL ?? process.env.UPSTASH_REDIS_REST_URL;
  const token =
    process.env.KV_REST_API_TOKEN ?? process.env.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) {
    const redis = new Redis({ url, token });
    return {
      get: (key) => redis.get(key),
      set: async (key, value) => void (await redis.set(key, value)),
    };
  }
  if (process.env.VERCEL) {
    throw new KvNotConfigured(
      "No Redis configured. Add Upstash Redis to this project in the Vercel dashboard (Storage tab).",
    );
  }
  const read = async (): Promise<Record<string, unknown>> => {
    try {
      return JSON.parse(await fs.readFile(FILE, "utf8"));
    } catch {
      return {};
    }
  };
  return {
    get: async <T>(key: string) => ((await read())[key] as T) ?? null,
    set: async (key, value) => {
      const all = await read();
      all[key] = value;
      await fs.mkdir(path.dirname(FILE), { recursive: true });
      await fs.writeFile(FILE, JSON.stringify(all));
    },
  };
}
