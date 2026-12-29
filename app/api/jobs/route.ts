import { environment } from "@/lib/cloudflare";
import { getJob, getOwnedImageJob, json, poll, representation } from "@/lib/jobs";
import { currentSession } from "@/lib/session";
import { sign } from "@/lib/security";
export async function GET(request: Request) {
  try {
    const env = await environment();
    const token=request.headers.get("authorization")?.replace(/^Bearer /, "") || "";
    let job;
    if(token) job=await getJob(env,token);
    else {
      const session=await currentSession(env,request.headers);
      if(!session)return json({error:"Sign in to recover this request."},401);
      job=await getOwnedImageJob(env,session.user.id,new URL(request.url).searchParams.get("requestId") || "");
    }
    if (!job) return json({ error: "This result is unavailable or expired." }, 404);
    await poll(env, job, new URL(request.url).origin);
    return json({...await representation(env, job),...(!token?{token:await sign(env.JOB_SIGNING_SECRET!,job.id,"job",job.expires_at)}:{})});
  } catch { return json({ error: "We couldn't check your result. Please try again later." }, 503); }
}
