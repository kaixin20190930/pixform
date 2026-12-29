"use client";
import { JobError, JobFailure } from "./JobError";

import { useEffect, useRef, useState } from "react";
import { styles } from "@/lib/content";
import { authClient } from "@/lib/auth-client";
import { readImageJob, saveImageJob, forgetImageJob, type SavedImageJob } from "@/lib/browser-job";

type Job = { jobId?: string; token?: string; status: string; output?: string; error?: string };
function event(name: string, properties: Record<string, string | number> = {}) {
  // No filenames, image URLs, photo contents or IPs are sent in event properties.
  window.dispatchEvent(new CustomEvent("pixform:event", { detail: { name, properties } }));
}
export default function Studio({ enabled, billingEnabled, initialStyle }: { enabled: boolean; billingEnabled: boolean; initialStyle: string }) {
  const { data: session, isPending } = authClient.useSession();
  const [credits,setCredits]=useState<number|null>(null);
  const [style, setStyle] = useState(initialStyle);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [result, setResult] = useState("");
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState("idle");
  const [error, setError] = useState<string | Error>("");
  const [dragging, setDragging] = useState(false);
  const [seconds, setSeconds] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const generation = useRef(0);
  const requestId = useRef("");
  const active = useRef(false);
  const busy = ["starting", "processing", "uploading"].includes(status);
  const locked = busy || pending;
  useEffect(() => { if (!requestId.current) setStyle(initialStyle); }, [initialStyle]);
  useEffect(() => {
    if (isPending || billingEnabled && !session) return;
    let saved:SavedImageJob|null;
    try {saved=readImageJob(window.sessionStorage,session?.user.id || null);} catch {return;}
    if (!saved) return;
    if (!styles.some(s=>s.id===saved.style)) {forgetImageJob(window.sessionStorage);return;}
    requestId.current=saved.id;setToken(saved.token || "");setStyle(saved.style);setPending(true);
    void generate(saved);
  }, [billingEnabled,isPending,session?.user.id]);
  useEffect(() => {
    function syncStyleHash() {
      if (requestId.current) return;
      const match = window.location.hash.match(/^#studio-([a-z-]+)$/);
      if (!match || !styles.some((candidate) => candidate.id === match[1])) return;
      setStyle(match[1]);
      window.requestAnimationFrame(() => document.getElementById("studio")?.scrollIntoView({ block: "start" }));
    }
    syncStyleHash();
    window.addEventListener("hashchange", syncStyleHash);
    return () => window.removeEventListener("hashchange", syncStyleHash);
  }, []);
  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const url = URL.createObjectURL(file); setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  useEffect(() => {
    if (!busy) return;
    const timer = window.setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => () => { generation.current++;active.current=false; }, []);
  useEffect(()=>{if(!billingEnabled||!session)return;const load=()=>fetch("/api/account/credits",{cache:"no-store"}).then(r=>r.ok?r.json():null).then(v=>v&&setCredits(v.total));load();window.addEventListener("pixform:credits",load);return()=>window.removeEventListener("pixform:credits",load);},[billingEnabled,session]);
  function select(next?: File) {
    if (!next || locked) return;
    setError("");
    if (!["image/jpeg", "image/png", "image/webp"].includes(next.type)) { setError("Choose a JPG, PNG or WEBP image."); return; }
    if (next.size > 10 * 1024 * 1024) { setError("Your image is larger than 10 MB. Choose a smaller image."); return; }
    if (!next.size) { setError("This file is empty. Please choose another image."); return; }
    setFile(next); setResult(""); setToken(""); setStatus("idle");
    event("upload", { format: next.type });
  }
  function clearRequest() {
    generation.current++;active.current=false;
    forgetImageJob(window.sessionStorage);requestId.current="";setToken("");setPending(false);setStatus("idle");setError("");
  }
  async function generate(saved?: SavedImageJob) {
    if (active.current || isPending) return;
    let access=saved?.token || token;
    const existingId=saved?.id || requestId.current;
    if (!existingId && !file) return;
    if (!existingId && !enabled) { setError("Image generation is being prepared. Please check back soon."); return; }
    if (billingEnabled && !session) { await authClient.signIn.social({provider:"google",callbackURL:window.location.href}); return; }
    const run = ++generation.current;
    active.current=true;
    setError("");setResult("");setSeconds(0);setStatus(existingId?"processing":"uploading");
    const jobStyle=saved?.style || style;
    function forget() {forgetImageJob(window.sessionStorage);requestId.current="";setToken("");setPending(false);}
    async function check() {
      const response=await fetch(access?"/api/jobs":`/api/jobs?requestId=${encodeURIComponent(requestId.current)}`,{
        ...(access?{headers:{Authorization:`Bearer ${access}`}}:{}),cache:"no-store",
      });
      const value=await response.json();
      if(run!==generation.current)throw new Error("Request check canceled.");
      if (!response.ok) {
        // A missing tokenless request may still be starting; never silently resubmit it.
        if (response.status===404 && access) forget();
        throw new Error(value.error || "We couldn't check this request. Check the same job again shortly.");
      }
      return value as Job;
    }
    try {
      let job:Job;
      if (existingId) job=await check();
      else {
        requestId.current=crypto.randomUUID();
        if(!saveImageJob(window.sessionStorage,{id:requestId.current,style:jobStyle,userId:session?.user.id || null})) {
          requestId.current="";throw new Error("Your browser couldn't save this request. Enable session storage before generating.");
        }
        setPending(true);event("generate",{style:jobStyle});
        const body=new FormData();body.set("image",file!);body.set("style",jobStyle);body.set("requestId",requestId.current);
        const response=await fetch("/api/generate",{method:"POST",body});job=await response.json();
        if(run!==generation.current)return;
        if(!response.ok){
          if([400,401,402,403,409,410,413,429].includes(response.status))forget();
          throw new JobFailure(job.error || "We couldn't confirm this request. Check the existing job before starting over.", job.jobId);
        }
      }
      if (run!==generation.current) return;
      access=job.token || access;
      if(!access)throw new Error("We couldn't confirm this request. Check the existing job again shortly.");
      setToken(access);setPending(true);
      saveImageJob(window.sessionStorage,{id:requestId.current,token:access,style:jobStyle,userId:session?.user.id || null});
      window.dispatchEvent(new Event("pixform:credits"));
      for (let poll = 0; poll < 120; poll++) {
        if (run !== generation.current) return;
        setStatus(job.status);
        if (job.status === "succeeded" && job.output) {
          setResult(job.output); setStatus("succeeded"); window.dispatchEvent(new Event("pixform:credits")); return;
        }
        if (["failed", "canceled"].includes(job.status)) {
          forget();throw new JobFailure(`${job.error || "We couldn't create this image."}${billingEnabled?" Reserved credits were returned.":""}`, job.jobId);
        }
        await new Promise(r => setTimeout(r, 2000));
        if(run!==generation.current)return;
        job=await check();
      }
      throw new Error("Still processing. Check the existing job again; this does not start another generation.");
    } catch (e) {
      if (run !== generation.current) return;
      setError(e instanceof Error ? e : "Something went wrong. Your original is still here.");
      setStatus(requestId.current?"paused":"failed");
    } finally {
      if(run===generation.current){active.current=false;window.dispatchEvent(new Event("pixform:credits"));}
    }
  }
  async function download() {
    try {
      const response = await fetch("/api/download", { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error();
      const url = URL.createObjectURL(await response.blob());
      const ext = response.headers.get("content-type")?.includes("webp") ? "webp" : response.headers.get("content-type")?.includes("jpeg") ? "jpg" : "png";
      const a = document.createElement("a"); a.href = url; a.download = `pixform-${style}.${ext}`; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000); event("download", { style });
    } catch { setError("This download is unavailable or has expired. Please generate a new image."); }
  }
  return <div className="studio" id="studio" aria-label="Image transformation studio">
    <div className="studio-top"><span><i /> YOUR CREATIVE WORKSPACE</span><span>01 / IMAGE TO IMAGE</span></div>
    <div className="studio-body">
      <div className="controls">
        <div className="control-label"><span>01</span> Start with your photo</div>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="visually-hidden" id="photo" disabled={locked} onChange={e => select(e.target.files?.[0])} />
        <button className={`upload ${dragging ? "dragging" : ""} ${preview ? "has-photo" : ""}`} type="button" disabled={locked}
          onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)}
          onDrop={e => { e.preventDefault(); setDragging(false); select(e.dataTransfer.files[0]); }}>
          {preview ? <><img src={preview} width={420} height={180} alt="Your selected original" /><span className="replace">↻ Replace photo</span></> : <><span className="upload-icon" aria-hidden>↥</span><strong>Click or drag image here</strong><small>JPG / PNG / WEBP, up to 10 MB</small></>}
        </button>
        <fieldset disabled={locked}><legend className="control-label"><span>02</span> Pick your perspective</legend><div className="style-options">
          {styles.map(s => <button type="button" key={s.id} aria-pressed={style === s.id} onClick={() => setStyle(s.id)} className={style === s.id ? "selected" : ""}><span aria-hidden style={{ background: s.color }}>{s.mark}</span>{s.name}</button>)}
        </div></fieldset>
        <button className="generate" disabled={(!file&&!pending)||busy||isPending||!!result} onClick={()=>void generate()}>{busy ? "Creating your image…" : pending?"Check existing job":billingEnabled&&!session ? "Sign in to generate" : "Generate Image"}{busy&&<span aria-hidden>◌</span>}</button>
        <p className="availability">{billingEnabled ? `1 credit per image${credits===null?"":` · ${credits} available`}` : enabled ? "Limited preview access" : "Preview the studio · Generation opens soon"}</p>
        {pending&&<p className="slot-hint">Refreshing this tab recovers the same request while it is available. Original photos are not saved in browser storage.</p>}
      </div>
      <div className="result-panel">
        <div className="result-heading"><span>Your next perspective</span><span className="live-label">{result ? "AFTER" : "PREVIEW"}</span></div>
        <div className={`result-canvas ${result ? "complete" : ""}`}>
          {result ? <img src={result} alt={`Your photo transformed in ${style} style`} width={768} height={768} /> : busy ?
            <div className="waiting" role="status"><span className="spinner" aria-hidden /><h3>{status === "starting" ? "Waiting for the model" : status === "uploading" ? "Preparing your photo" : "A new perspective is taking shape"}</h3><p>{seconds}s elapsed · Keep this tab open</p><progress aria-label="Generating image" /><small>The model does not report an exact queue position.</small></div> :
            <div className="empty-result"><div className="abstract-art" aria-hidden><span /><span /><span /><i>✳</i></div><p>A familiar photo.<br /><em>An entirely new feeling.</em></p><small>Your generated image will appear here.</small></div>}
        </div>
        <div className="result-actions">
          {result ? <><button className="dark-button" onClick={download}>Download ↓</button><button disabled={!file} onClick={() => { event("try_again", { style }); clearRequest();setResult("");document.querySelector("fieldset button")?.scrollIntoView({ block: "nearest" }); }}>Try another style</button><button onClick={() => {clearRequest();setFile(null);setResult("");if(input.current)input.current.value="";}}>Start over</button></> : <>{pending&&<button disabled={busy} onClick={()=>{clearRequest();setFile(null);setResult("");if(input.current)input.current.value="";}}>Start over</button>}<span>◉ Original stays yours</span><span>Made for a little experimentation</span></>}
        </div>
      </div>
    </div>
    <JobError error={error} />
  </div>;
}
