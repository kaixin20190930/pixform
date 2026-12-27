import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { encode } from "fast-png";
import { startClothes, pollClothes, CLOTHES_MODEL, CLOTHES_PROMPT } from "../lib/clothes-jobs.ts";
import { clothesEnabled, clothesPublished } from "../lib/clothes-config.ts";
import { clothesImage } from "../lib/clothes-image.ts";
import { sweep } from "../lib/cleanup.ts";
import type { Env } from "../lib/cloudflare.ts";
import type { Job } from "../lib/jobs.ts";
function fixture() {
  const db=new DatabaseSync(":memory:");
  for (const name of ["0001_initial.sql","0002_daily_metrics.sql","0003_auth_billing.sql","0004_billing_safety.sql","0005_multiple_face_swap.sql"]) db.exec(readFileSync(new URL(`../migrations/${name}`,import.meta.url),"utf8"));
  function prepare(sql:string) {
    let args:unknown[]=[];
    return {bind(...values:unknown[]){args=values;return this;},async first(){return db.prepare(sql).get(...args as never[])||null;},async all(){return {results:db.prepare(sql).all(...args as never[])};},async run(){return db.prepare(sql).run(...args as never[]);}};
  }
  const objects=new Map<string,Uint8Array>();
  const env={DB:{prepare,async batch(statements:{run:()=>unknown}[]){return Promise.all(statements.map(s=>s.run()));}},MEDIA:{async put(key:string,value:Uint8Array){objects.set(key,value);},async delete(keys:string[]){keys.forEach(key=>objects.delete(key));}},FAL_KEY:"test",JOB_SIGNING_SECRET:"p".repeat(64),CLOTHES_PREVIEW_ENABLED:"true",BILLING_ENABLED:"true",APP_ORIGIN:"https://pixform-clothes-preview.liukai19911010.workers.dev"} as unknown as Env;
  const balance=()=>Number(db.prepare("SELECT permanent_credits FROM billing_accounts WHERE user_id='test-user'").get()?.permanent_credits || 0);
  const getJob=(id:string)=>db.prepare("SELECT * FROM jobs WHERE id=?").get(id) as Job;
  const image=encode({width:256,height:256,depth:8,channels:3,data:new Uint8Array(256*256*3).fill(100)});
  function request(id:string){const form=new FormData();form.set("requestId",id);form.set("permission","yes");form.set("garment",new Blob([new Uint8Array(image)],{type:"image/png"}),"garment.png");form.set("image",new Blob([new Uint8Array(image)],{type:"image/png"}),"photo.png");return new Request("https://pixform-clothes-preview.liukai19911010.workers.dev/api/ai-clothes-swap",{method:"POST",headers:{origin:"https://pixform-clothes-preview.liukai19911010.workers.dev","cf-connecting-ip":"192.0.2.1"},body:form});}
  return {env,db,objects,balance,getJob,request};
}

test("clothes is fail-closed in production; portrait 1K PNG stays colored",()=>{
 const f=fixture();assert.equal(clothesEnabled(f.env),true);assert.equal(clothesPublished(f.env),false);
 assert.equal(clothesEnabled({...f.env,APP_ORIGIN:"https://pixform.ai"}),false);
 assert.equal(clothesEnabled({...f.env,APP_ORIGIN:"https://attacker.test",CLOTHES_ENABLED:"true"}),false);
 assert.equal(clothesPublished({...f.env,APP_ORIGIN:"https://pixform.ai",CLOTHES_ENABLED:"true"}),true);
 const image=encode({width:843,height:1264,depth:8,channels:3,data:new Uint8Array(843*1264*3).fill(100)});
 assert.throws(()=>clothesImage(image));assert.equal(clothesImage(image,true).height,1264);f.db.close();
});

test("one fixed two-image call, duplicate protection, background completion and 10-credit capture",async()=>{
 const f=fixture(), original=globalThis.fetch;let calls=0;
 const output=encode({width:256,height:256,depth:8,channels:3,data:new Uint8Array(256*256*3).fill(100)});
 globalThis.fetch=async(url,init)=>{
  if(init?.method==="POST"){
   calls++;assert.equal(String(url),`https://queue.fal.run/${CLOTHES_MODEL}`);
   const b=JSON.parse(String(init.body));assert.equal(b.prompt,CLOTHES_PROMPT);assert.equal(b.image_urls.length,2);
   assert.equal(b.resolution,"1K");assert.equal(b.num_images,1);assert.equal(b.limit_generations,true);assert.equal(b.enable_web_search,false);assert.equal(b.enable_image_search,false);assert.equal(b.safety_tolerance,"2");
   assert.equal(new Headers(init.headers).get("X-Fal-No-Retry"),"1");return Response.json({request_id:"clothes-test"});
  }
  if(String(url).endsWith("/status"))return Response.json({status:"COMPLETED"});
  if(String(url).includes("/requests/"))return Response.json({images:[{url:"https://v3.fal.media/test.png"}]});
  return new Response(new Uint8Array(output),{headers:{"Content-Type":"image/png"}});
 };
 try{
  const id=crypto.randomUUID();const results=await Promise.all([startClothes(f.env,f.request(id),"test-user"),startClothes(f.env,f.request(id),"test-user")]);
  assert.ok(results.some(r=>r.status===202));assert.equal(calls,1);assert.equal(f.balance(),0);
  await sweep(f.env);const job=f.getJob(id);assert.equal(job.status,"succeeded");assert.equal(job.credits_reserved,10);
  assert.equal(f.db.prepare("SELECT state FROM credit_reservations WHERE job_id=?").get(id)?.state,"captured");
  assert.deepEqual(f.objects.get(`output/${id}`),output);
  await startClothes(f.env,f.request(id),"test-user");await pollClothes(f.env,f.getJob(id));assert.equal(calls,1);assert.equal(f.balance(),0);
  assert.equal(f.db.prepare("SELECT count(*) AS n FROM credit_ledger WHERE ref_id=?").get(id)?.n,1);
  assert.equal((await startClothes(f.env,f.request(crypto.randomUUID()),"test-user")).status,402);assert.equal(calls,1);
  assert.equal((await startClothes(f.env,f.request(id),"other-user")).status,409);
 }finally{globalThis.fetch=original;f.db.close();}
});

test("technical failures release once, uncertain submission never retries; invalid uploads never call fal",async()=>{
 const f=fixture(),original=globalThis.fetch;let mode="rejected",calls=0;
 globalThis.fetch=async(url,init)=>{
  if(init?.method==="POST"){calls++;if(mode==="uncertain")throw new Error("timeout");return Response.json({request_id:"clothes-fail"});}
  if(String(url).endsWith("/status"))return mode==="http422"?Response.json({error:"blocked"},{status:422}):Response.json(mode==="rejected"?{status:"COMPLETED",error:"rejected"}:{status:"COMPLETED"});
  if(String(url).includes("/requests/"))return Response.json({images:[{url:"https://attacker.test/image.png"}]});
  throw new Error("Must not fetch external host");
 };
 try{
  for(const value of ["rejected","uncertain","http422","invalid-output","expired"]){
   mode=value;const id=crypto.randomUUID();await startClothes(f.env,f.request(id),"test-user");
   if(mode==="expired"){f.db.prepare("UPDATE jobs SET expires_at=? WHERE id=?").run(Date.now()-1,id);await sweep(f.env);}else{await pollClothes(f.env,f.getJob(id));await pollClothes(f.env,f.getJob(id));}
   assert.equal(f.balance(),10,mode);assert.equal(f.db.prepare("SELECT state FROM credit_reservations WHERE job_id=?").get(id)?.state,"released");
   assert.equal(f.db.prepare("SELECT count(*) AS n FROM credit_ledger WHERE reason='generation_release' AND ref_id=?").get(id)?.n,1);
  }
  const body=new FormData();body.set("image",new Blob([new Uint8Array([1,2])],{type:"image/png"}),"bad.png");body.set("requestId",crypto.randomUUID());
  const before=calls;assert.equal((await startClothes(f.env,new Request("https://pixform-clothes-preview.liukai19911010.workers.dev/api/ai-clothes-swap",{method:"POST",body}),"test-user")).status,400);assert.equal(calls,before);assert.equal(calls,5);
 }finally{globalThis.fetch=original;f.db.close();}
});
