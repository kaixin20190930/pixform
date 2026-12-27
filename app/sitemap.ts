import { clothesPublished } from "@/lib/clothes-config";
import { textRemoverPublished } from "@/lib/text-remover-config";
import type { MetadataRoute } from "next";
import { environment } from "@/lib/cloudflare";
import { coloringPublished } from "@/lib/coloring-config";
import { ANTIGRAVITY_GUIDE_PUBLISHED } from "@/lib/release";
export const dynamic = "force-dynamic";
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  let coloring = false,textRemover=false,clothes=false; try { const env=await environment();coloring=coloringPublished(env);textRemover=textRemoverPublished(env);clothes=clothesPublished(env); } catch {}
  return ["", "/multiple-face-swap", "/pricing", "/about", "/privacy", "/terms", ...(ANTIGRAVITY_GUIDE_PUBLISHED ? ["/nano-banana-3-antigravity"] : []), ...(coloring ? ["/photo-to-coloring-page"] : []), ...(textRemover ? ["/text-remover"] : []), ...(clothes ? ["/ai-clothes-swap"] : [])].map(path => ({ url: `https://pixform.ai${path || "/"}` }));
}
