import type { Env } from "./cloudflare";

export const CLOTHES_PREVIEW_ORIGIN = "https://pixform-clothes-preview.liukai19911010.workers.dev";
export function clothesOrigin(env: Env) { return env.APP_ORIGIN || "https://pixform.ai"; }
export function clothesPreview(env: Env) {
  return env.CLOTHES_PREVIEW_ENABLED === "true" && clothesOrigin(env) === CLOTHES_PREVIEW_ORIGIN;
}
export function clothesEnabled(env: Env) {
  const configured = env.BILLING_ENABLED === "true" && !!env.DB && !!env.MEDIA && !!env.FAL_KEY && (env.JOB_SIGNING_SECRET?.length || 0) >= 32;
  return configured && (clothesPreview(env) || env.CLOTHES_ENABLED === "true" && clothesOrigin(env) === "https://pixform.ai");
}
export function clothesPublished(env: Env) {
  return clothesEnabled(env) && env.CLOTHES_ENABLED === "true" && clothesOrigin(env) === "https://pixform.ai";
}
