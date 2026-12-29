"use client";
import { JobError, JobFailure } from "./JobError";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { authClient } from "@/lib/auth-client";

type JobView = { jobId?: string; token?: string; status: string; output?: string; error?: string };
const KEY = "pixform:clothes:request", DRAFT = "pixform:clothes:draft";
async function prepare(file: File) {
  const image = await createImageBitmap(file);
  try {
    if (Math.min(image.width, image.height) < 128) throw new Error("Choose photos at least 128 pixels wide and tall.");
    const scale = Math.min(1, 1024 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale); canvas.height = Math.round(image.height * scale);
    if (Math.min(canvas.width, canvas.height) < 128) throw new Error("Choose a less narrow photo.");
    const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("This browser cannot prepare the photos.");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error("Choose a different photo.")), "image/png"));
  } finally { image.close(); }
}
function dataUrl(blob: Blob) { return new Promise<string>((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = reject; r.readAsDataURL(blob); }); }
function restoredFile(value: string, name: string) {
  if (!value.startsWith("data:image/png;base64,") || value.length > 14000000) throw new Error("Invalid draft");
  return new File([Uint8Array.from(atob(value.split(",")[1]), c => c.charCodeAt(0))], name, { type: "image/png" });
}
function PhotoSlot({ label, hint, file, disabled, onSelect }: { label: string; hint: string; file: File | null; disabled: boolean; onSelect: (file?: File) => void }) {
  const input = useRef<HTMLInputElement>(null), [url, setUrl] = useState("");
  useEffect(() => { if (!file) { setUrl(""); return; } const next = URL.createObjectURL(file); setUrl(next); return () => URL.revokeObjectURL(next); }, [file]);
  return <div className="face-slot"><p className="control-label">{label}</p><p className="slot-hint">{hint}</p><input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" aria-label={`Upload ${label.toLowerCase()}`} disabled={disabled} onChange={e => onSelect(e.target.files?.[0])} /><button type="button" className="upload" aria-label={`Choose ${label.toLowerCase()}`} disabled={disabled} onClick={() => input.current?.click()} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (!disabled) onSelect(e.dataTransfer.files[0]); }}>{url ? <><img src={url} alt={label} width={512} height={512} /><span className="replace">Replace photo</span></> : <><span className="upload-icon" aria-hidden>↥</span><strong>Click or drag here</strong><small>JPG / PNG / WEBP · 10 MB</small></>}</button></div>;
}
export default function ClothesStudio({ preview = true }: { preview?: boolean }) {
  const { data: session, isPending } = authClient.useSession();
  const [person, setPerson] = useState<File | null>(null), [garment, setGarment] = useState<File | null>(null);
  const [consent, setConsent] = useState(false), [credits, setCredits] = useState<number | null>(null);
  const [status, setStatus] = useState("idle"), [error, setError] = useState<string | Error>(""), [result, setResult] = useState(""), [token, setToken] = useState("");
  const [original, setOriginal] = useState(""), [showOriginal, setShowOriginal] = useState(false);
  const active = useRef(false), mounted = useRef(true), requestId = useRef("");
  const busy = ["uploading", "starting", "processing", "saving"].includes(status), locked = busy || !!token || !!requestId.current;
  useEffect(() => {
    mounted.current = true;
    try {
      const saved = JSON.parse(sessionStorage.getItem(KEY) || "null");
      if (saved?.id) { requestId.current = saved.id; setToken(saved.token || ""); setStatus("paused"); }
      const draft = JSON.parse(sessionStorage.getItem(DRAFT) || "null");
      if (draft) { setPerson(restoredFile(draft.person, "person.png")); setGarment(restoredFile(draft.garment, "garment.png")); setConsent(true); }
    } catch { sessionStorage.removeItem(DRAFT); }
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => { if (!person) { setOriginal(""); return; } const url = URL.createObjectURL(person); setOriginal(url); return () => URL.revokeObjectURL(url); }, [person]);
  useEffect(() => {
    if (!session) { setCredits(null); return; }
    const load = () => fetch("/api/account/credits", { cache: "no-store" }).then(r => r.ok ? r.json() : null).then(v => { if (v) setCredits(v.total); }).catch(() => {});
    load(); window.addEventListener("pixform:credits", load); return () => window.removeEventListener("pixform:credits", load);
  }, [session]);
  function select(file: File | undefined, kind: "person" | "garment") {
    if (!file || active.current || locked) return;
    if (!file.size || file.size > 10 * 1024 * 1024 || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPG, PNG or WebP photo under 10 MB."); return; }
    (kind === "person" ? setPerson : setGarment)(file); setError(""); setResult(""); setStatus("idle"); setShowOriginal(false); sessionStorage.removeItem(DRAFT);
  }
  async function generate() {
    if (active.current || isPending || (!token && (!person || !garment || !consent))) return;
    active.current = true; setError(""); setStatus("uploading");
    try {
      if (!session) {
        const [a, b] = await Promise.all([prepare(person!), prepare(garment!)]);
        try { sessionStorage.setItem(DRAFT, JSON.stringify({ person: await dataUrl(a), garment: await dataUrl(b) })); }
        catch { setError("Your browser could not keep these photos during sign-in. Sign in using the header, then choose them again."); setStatus("idle"); return; }
        const response = await authClient.signIn.social({ provider: "google", callbackURL: `${window.location.origin}/ai-clothes-swap#clothes-studio` });
        if (response.error) throw new Error("Sign-in could not start. Please try again.");
        return;
      }
      if (!token && !requestId.current && credits !== null && credits < 10) throw new Error("You need 10 credits for this generation.");
      let access = token, job: JobView = { status: "processing" };
      if (!access) {
        const [a, b] = await Promise.all([prepare(person!), prepare(garment!)]);
        requestId.current ||= crypto.randomUUID();
        // Persist before POST. An uncertain response must reuse this ID, never start another paid call.
        sessionStorage.setItem(KEY, JSON.stringify({ id: requestId.current }));
        sessionStorage.setItem(DRAFT, JSON.stringify({ person: await dataUrl(a), garment: await dataUrl(b) }));
        const body = new FormData(); body.set("image", a, "person.png"); body.set("garment", b, "garment.png"); body.set("requestId", requestId.current); body.set("permission", "yes");
        const response = await fetch("/api/ai-clothes-swap", { method: "POST", body }); job = await response.json();
        if (!response.ok) {
          if ([400, 401, 402, 403, 410, 413].includes(response.status)) { sessionStorage.removeItem(KEY); requestId.current = ""; }
          throw new Error(job.error || "We could not confirm the request. Check it again shortly.");
        }
        access = job.token || ""; if (!access) throw new Error("We could not confirm your request.");
        setToken(access); sessionStorage.setItem(KEY, JSON.stringify({ id: requestId.current, token: access })); sessionStorage.removeItem(DRAFT);
      }
      for (let i = 0; i < 180; i++) {
        if (!mounted.current) return;
        setStatus(job.status);
        if (job.status === "succeeded" && job.output) { setResult(job.output); return; }
        if (job.status === "failed") { sessionStorage.removeItem(KEY); sessionStorage.removeItem(DRAFT); setToken(""); requestId.current = ""; throw new JobFailure(job.error || "Generation failed. Reserved credits were returned.", job.jobId); }
        await new Promise(resolve => setTimeout(resolve, 2000));
        const response = await fetch("/api/jobs", { headers: { Authorization: `Bearer ${access}` }, cache: "no-store" }); job = await response.json();
        if (!response.ok) { if (response.status === 404) { sessionStorage.removeItem(KEY); setToken(""); requestId.current = ""; } throw new Error(job.error || "We could not check the request. Check it again shortly."); }
      }
      throw new Error("Processing is taking longer. Check request continues the same job without another charge.");
    } catch (e) { if (mounted.current) { setStatus("paused"); setError(e instanceof Error ? e : "Check this request again shortly."); } }
    finally { active.current = false; window.dispatchEvent(new Event("pixform:credits")); }
  }
  async function download() {
    try { const response = await fetch("/api/download", { headers: { Authorization: `Bearer ${token}` } }); if (!response.ok) throw new Error(); const url = URL.createObjectURL(await response.blob()); const a = document.createElement("a"); a.href = url; a.download = "pixform-ai-clothes-swap.png"; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    catch { setError("The download is unavailable or expired."); }
  }
  function another() { sessionStorage.removeItem(KEY); sessionStorage.removeItem(DRAFT); setPerson(null); setGarment(null); setConsent(false); setToken(""); setResult(""); requestId.current = ""; setStatus("idle"); setError(""); setShowOriginal(false); }
  return <div className="studio face-studio" id="clothes-studio" aria-label="AI clothes swap studio"><div className="studio-top"><span><i /> ONE PERSON. ONE TOP.</span><span>{preview ? "ISOLATED PREVIEW" : "AI CLOTHES SWAP"}</span></div><div className="face-workspace"><div className="face-inputs"><div className="face-uploads"><PhotoSlot label="Person photo" hint="One adult, clear upper body" file={person} disabled={locked} onSelect={f => select(f, "person")} /><PhotoSlot label="Garment photo" hint="One complete top, simple background" file={garment} disabled={locked} onSelect={f => select(f, "garment")} /></div><label className="face-consent"><input type="checkbox" checked={consent} disabled={locked} onChange={e => setConsent(e.target.checked)} />I have permission to use both photos. The person is an adult.</label><p className="slot-hint">AI styling preview. Faces, poses, backgrounds and garment details may change. Check the result before using it.</p><button className="generate" disabled={busy || isPending || !!result || (!token && (!person || !garment || !consent)) || !!session && credits !== null && credits < 10 && !token && !requestId.current} onClick={generate}>{busy ? "Changing your top…" : token || requestId.current ? "Check request" : !session ? "Sign in to change clothes · 10 credits" : "Change clothes · 10 credits"}</button><p className="availability">10 credits per image{credits !== null ? ` · ${credits} available` : " · 10 welcome credits with Google sign-in"}. <Link href="/pricing">See pricing</Link></p>{session && credits !== null && credits < 10 && !token && !result && <p><Link href="/pricing">Get more credits</Link></p>}</div><div className="result-panel face-result"><div className="result-heading"><span>{showOriginal ? "Original photo" : "Your clothes swap"}</span><span>{result ? "RESULT" : "PREVIEW"}</span></div><div className={`result-canvas ${result ? "complete" : ""}`}>{result ? <img src={showOriginal && original ? original : result} alt={showOriginal ? "Original person photo" : "AI clothes swap result"} width={1024} height={1024} /> : busy ? <div className="waiting" role="status"><span className="spinner" aria-hidden /><p>Creating your clothes preview</p><progress aria-label="Changing clothes" /><small>Processing times vary. Checking does not start another generation.</small></div> : <div className="empty-result"><p>Your photo.<br /><em>A different top.</em></p><small>One styling preview, ready to download.</small></div>}</div><div className="result-actions">{result ? <><button className="dark-button" onClick={download}>Download PNG ↓</button>{original && <button onClick={() => setShowOriginal(!showOriginal)}>{showOriginal ? "Show result" : "Show original"}</button>}<button onClick={another}>Use another photo</button></> : <span>PNG download · Temporary storage</span>}</div></div></div><JobError error={error} /></div>;
}
