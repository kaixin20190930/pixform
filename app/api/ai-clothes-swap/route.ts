import { environment } from "@/lib/cloudflare";
import { clothesEnabled, clothesOrigin } from "@/lib/clothes-config";
import { startClothes } from "@/lib/clothes-jobs";
import { currentSession, sameOrigin } from "@/lib/session";
import { json } from "@/lib/jobs";

export async function POST(request: Request) {
  try {
    const env = await environment();
    if (!clothesEnabled(env)) return json({ error: "Clothes swap is temporarily unavailable." }, 503);
    if (!sameOrigin(request) || new URL(request.url).origin !== clothesOrigin(env)) return json({ error: "Use the Pixform website." }, 403);
    const session = await currentSession(env, request.headers);
    if (!session) return json({ error: "Sign in to try clothes swap.", code: "AUTH_REQUIRED" }, 401);
    return await startClothes(env, request, session.user.id);
  } catch { return json({ error: "The service is temporarily unavailable. Check your request before trying again." }, 503); }
}
