import type { Env } from "./cloudflare";
import { finish, json, representation, type Job } from "./jobs.ts";
import { digest, sign, MAX_IMAGE_BYTES } from "./security.ts";
import { ensureBillingAccount, reserveCredits, settleCredits } from "./billing/credits.ts";
import { TOOL_RATES } from "./billing/catalog.ts";
import { clothesImage } from "./clothes-image.ts";


export const CLOTHES_TOOL = "ai-clothes-swap";
export const CLOTHES_MODEL = "fal-ai/gemini-3.1-flash-image-preview/edit";
export const CLOTHES_PROMPT = "Edit only the upper-body clothing on the person in the first image. Dress that same person in only the top shown in the second image. The second image is a garment reference, not an identity or pose reference; ignore any person, trousers, bag and background in it. Preserve the first person's facial identity, hair, body proportions, pose, hands, phone, lower-body clothes, shoes, framing and background. Keep the top's color, texture and printed logo faithful to the reference. Make a realistic virtual try-on photo, not a new fashion photoshoot. Return exactly one image.";

class FalError extends Error { status: number; constructor(status: number) { super(`Fal HTTP ${status}`); this.status=status; } }
async function fal(env: Env, path: string, init: RequestInit = {}) {
  const response = await fetch(`https://queue.fal.run/${path}`, { ...init, headers: { Authorization: `Key ${env.FAL_KEY}`, "Content-Type": "application/json", "X-Fal-No-Retry": "1", "X-Fal-Request-Start-Timeout": "120", "X-Fal-Store-IO": "0", "X-Fal-Object-Lifecycle-Preference": JSON.stringify({ expiration_duration_seconds: 3600 }), ...init.headers }, signal: AbortSignal.timeout(20000), redirect: "manual", cache: "no-store" });
  if (!response.ok) throw new FalError(response.status);
  return response.json();
}
function requestPath(id: string) {
  if (!/^[a-zA-Z0-9-]{1,100}$/.test(id)) throw new Error("Invalid request id");
  // Queue retrieval uses owner/app, not the complete model endpoint.
  return `fal-ai/gemini-3.1-flash-image-preview/requests/${id}`;
}
export function falImageUrl(value: unknown) {
  if (typeof value !== "string") throw new Error("Missing result");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || !(url.hostname === "fal.media" || url.hostname.endsWith(".fal.media"))) throw new Error("Invalid result host");
  return url.href;
}

// User identity is supplied only by the authenticated route, never by the form.
export async function startClothes(env: Env, request: Request, userId: string) {
  const origin = new URL(request.url).origin;
  const reader = request.body?.getReader();
  if (!reader) return json({error:"Choose a photo."},400);
  const chunks: Uint8Array[] = []; let length = 0;
  while (true) { const {done,value} = await reader.read(); if (done) break; length += value.length; if (length > 2 * MAX_IMAGE_BYTES + 65536) { await reader.cancel(); return json({error:"Choose two photos under 10 MB each."},413); } chunks.push(value); }
  const bytes = new Uint8Array(length); let offset=0; for (const chunk of chunks) { bytes.set(chunk,offset); offset+=chunk.length; }
  let form: FormData;
  try { form = await new Response(bytes,{headers:{"Content-Type":request.headers.get("content-type") || ""}}).formData(); } catch { return json({error:"Choose a valid photo."},400); }
  const file = form.get("image"), id = String(form.get("requestId") || "");
  if (!(file instanceof File) || !file.size || file.size > MAX_IMAGE_BYTES || file.type !== "image/png" || !/^[a-f0-9-]{36}$/.test(id)) return json({error:"Choose a photo and prepare it again."},400);
  const garment = form.get("garment");
  if (!(garment instanceof File) || !garment.size || garment.size > MAX_IMAGE_BYTES || garment.type !== "image/png") return json({error:"Choose one clear upper-body garment reference."},400);
  if (form.get("permission") !== "yes") return json({error:"Confirm permission to use both photos and an adult single-person photo."},400);
  const data = new Uint8Array(await file.arrayBuffer()), garmentData = new Uint8Array(await garment.arrayBuffer());
  try { clothesImage(data); clothesImage(garmentData); } catch { return json({error:"The prepared photos are invalid. Choose clear JPG, PNG or WebP photos with both dimensions at least 128 pixels."},400); }
  const existing = await env.DB.prepare("SELECT * FROM jobs WHERE id=?").bind(id).first<Job>();
  if (existing) {
    if (existing.user_id !== userId || existing.tool !== CLOTHES_TOOL) return json({error:"Choose another request."},409);
    if (existing.expires_at <= Date.now()) return json({error:"This request has expired. Start a new generation."},410);
    return json({token:await sign(env.JOB_SIGNING_SECRET!,id,"job",existing.expires_at),...await representation(env,existing)},202);
  }
  const now=Date.now();
  const ip = request.headers.get("cf-connecting-ip") || (new URL(origin).hostname === "localhost" ? "local-preview" : "");
  if (!ip) return json({error:"The connection could not be verified."},403);
  const ipHash = await digest(env.JOB_SIGNING_SECRET!,`ip:${ip}`);
  const allowed = await env.DB.prepare("INSERT OR IGNORE INTO usage (id,ip_hash,created_at) SELECT ?,?,? WHERE (SELECT count(*) FROM usage WHERE ip_hash=? AND created_at>?)<60 RETURNING id").bind(id,ipHash,now,ipHash,now-3600000).first();
  if (!allowed) return json({error:"Request already received or too many requests. Check the same request again shortly."},429);
  await ensureBillingAccount(env,userId);
  const credits = TOOL_RATES[CLOTHES_TOOL];
  if (!await reserveCredits(env,{jobId:id,userId,tool:CLOTHES_TOOL,credits})) return json({error:"You need 10 credits for this generation.",code:"INSUFFICIENT_CREDITS"},402);
  const job: Job = {id,prediction_id:null,status:"starting",style:CLOTHES_TOOL,attempts:1,created_at:now,expires_at:now+7200000,output_key:null,output_type:null,error:null,user_id:userId,tool:CLOTHES_TOOL,credits_reserved:credits};
  try {
    await env.DB.prepare("INSERT INTO jobs (id,status,style,attempts,created_at,expires_at,user_id,tool,credits_reserved) VALUES (?,'starting',?,1,?,?,?,?,?)").bind(id,CLOTHES_TOOL,now,job.expires_at,userId,CLOTHES_TOOL,credits).run();
    await env.MEDIA.put(`input/${id}`,data,{httpMetadata:{contentType:"image/png"}});
    await env.MEDIA.put(`face/${id}`,garmentData,{httpMetadata:{contentType:"image/png"}});
    // Both prepared inputs are bounded to 1024px; the client cannot override model parameters.
    const submitted = await fal(env,CLOTHES_MODEL,{method:"POST",body:JSON.stringify({prompt:CLOTHES_PROMPT,num_images:1,resolution:"1K",aspect_ratio:"auto",output_format:"png",safety_tolerance:"2",enable_web_search:false,enable_image_search:false,limit_generations:true,image_urls:[`data:image/png;base64,${Buffer.from(data).toString("base64")}`,`data:image/png;base64,${Buffer.from(garmentData).toString("base64")}`]})});
    requestPath(submitted.request_id);
    await env.DB.prepare("UPDATE jobs SET prediction_id=? WHERE id=?").bind(submitted.request_id,id).run();
  } catch {
    // Never repeat an uncertain POST: it could already have incurred provider charges.
    if (await env.DB.prepare("SELECT id FROM jobs WHERE id=?").bind(id).first()) await finish(env,job,"failed","We couldn't confirm generation started. Reserved credits were returned. Check this request before starting another.");
    else await settleCredits(env,id,false);
    return json({token:await sign(env.JOB_SIGNING_SECRET!,id,"job",job.expires_at),...await representation(env,job)},202);
  }
  return json({token:await sign(env.JOB_SIGNING_SECRET!,id,"job",job.expires_at),status:"starting"},202);
}

export async function pollClothes(env: Env, job: Job) {
  if (!job.prediction_id || !["starting","processing"].includes(job.status)) return;
  const path = requestPath(job.prediction_id);
  let status;
  try { status = await fal(env,`${path}/status`); } catch (error) {
    if (error instanceof FalError && [400,422].includes(error.status)) { await finish(env,job,"failed","The model could not process these photos. Your 10 credits were returned."); return; }
    throw error;
  }
  if (status.status !== "COMPLETED") return;
  if (status.error || status.error_type) { await finish(env,job,"failed","The model couldn't process this photo. Your 10 credits were returned."); return; }
  let result;
  try { result = await fal(env,path); } catch (error) {
    if (error instanceof FalError && [400,422].includes(error.status)) { await finish(env,job,"failed","The model couldn't process this photo. Your 10 credits were returned."); return; }
    throw error; // Temporary read failures are reconciled without resubmitting the model.
  }
  const lock = await env.DB.prepare("UPDATE jobs SET status='saving' WHERE id=? AND status IN ('starting','processing') RETURNING id").bind(job.id).first();
  if (!lock) return;
  try {
    if (result.has_nsfw_concepts?.some((v:boolean)=>v)) throw new Error("Safety rejection");
    if (result.images?.length !== 1) throw new Error("Expected one image");
    const response = await fetch(falImageUrl(result.images?.[0]?.url),{signal:AbortSignal.timeout(20000),redirect:"manual"});
    if (!response.ok || response.headers.get("content-type")?.split(";")[0] !== "image/png") throw new Error("Invalid PNG");
    const reader = response.body?.getReader(); if (!reader) throw new Error("Missing result");
    const chunks:Uint8Array[]=[]; let total=0;
    while(true) {const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>MAX_IMAGE_BYTES){await reader.cancel();throw new Error("Large result");}chunks.push(value);}
    const bytes=new Uint8Array(total);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    clothesImage(bytes,true);
    const output = bytes, key=`output/${job.id}`;
    await env.MEDIA.put(key,output,{httpMetadata:{contentType:"image/png"}});
    await env.DB.prepare("UPDATE jobs SET output_key=?,output_type='image/png' WHERE id=?").bind(key,job.id).run();
    await finish(env,job,"succeeded"); job.output_key=key;job.output_type="image/png";
    job.expires_at=Date.now()+3600000;
  } catch { await finish(env,job,"failed","We couldn't save a valid clothes-swap result. Your 10 credits were returned."); }
}
