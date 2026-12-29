import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { accountSummary } from "../lib/billing/account-summary.ts";
import { subscriptionCreditExpiry, type Balance } from "../lib/billing/credits.ts";
import { readImageJob, saveImageJob, forgetImageJob, clearPixformTasks, IMAGE_JOB_KEY } from "../lib/browser-job.ts";
import type { Env } from "../lib/cloudflare.ts";

const account:Balance={subscription_credits:12,permanent_credits:10,plan_key:"pro_monthly_v1",subscription_status:"active",current_period_end:2000,cancel_at_period_end:0,stripe_customer_id:"cus_fixture"};
test("account shows renewal, cancellation and overdue status without treating ended periods as future renewals",()=>{
  assert.deepEqual(accountSummary(account,1000),{plan:"Pro Monthly",status:"Active",periodLabel:"Next renewal",periodEnd:2000});
  const canceled=accountSummary({...account,plan_key:"pro_yearly_v1",cancel_at_period_end:1},1000);
  assert.equal(canceled.plan,"Pro Annual");assert.equal(canceled.periodLabel,"Cancellation takes effect");
  assert.equal(accountSummary(account,3000).periodLabel,"Last billing period ended");
  assert.equal(accountSummary({...account,subscription_status:"past_due"},1000).status,"Payment overdue");
  assert.equal(accountSummary(null).status,"No subscription");
});

test("credit expiry comes from the latest non-revoked paid grant, not an unpaid extended billing period",async()=>{
  const db=new DatabaseSync(":memory:");
  for(const file of ["0001_initial.sql","0002_daily_metrics.sql","0003_auth_billing.sql","0004_billing_safety.sql"])db.exec(readFileSync(new URL(`../migrations/${file}`,import.meta.url),"utf8"));
  db.prepare("INSERT INTO billing_accounts (user_id,current_period_end,updated_at) VALUES ('u',9000,1)").run();
  const grant=db.prepare("INSERT INTO credit_grants (id,user_id,bucket,source,credits,reset_existing,external_ref,expires_at,created_at) VALUES (?,'u','subscription','invoice',300,1,?,?,?)");
  grant.run("old","invoice:old",2000,1);grant.run("new","invoice:new",5000,2);grant.run("revoked","invoice:revoked",8000,3);
  db.prepare("UPDATE credit_grants SET revoked_at=4 WHERE id='revoked'").run();
  const env={DB:{prepare(sql:string){return{bind(...args:(string|number)[]){return{first:async()=>db.prepare(sql).get(...args)||null};}};}}} as unknown as Env;
  try {assert.equal(await subscriptionCreditExpiry(env,"u"),5000);assert.equal(await subscriptionCreditExpiry(env,"missing"),null);} finally {db.close();}
});

function storage(){
  const map=new Map<string,string>();
  return {get length(){return map.size;},key:(i:number)=>[...map.keys()][i] || null,getItem:(k:string)=>map.get(k)||null,setItem:(k:string,v:string)=>{map.set(k,v);},removeItem:(k:string)=>{map.delete(k);}};
}
test("task metadata restores only to its owner; corrupt storage is cleared and logout removes all Pixform task drafts",()=>{
  const s=storage(),job={id:crypto.randomUUID(),style:"watercolor",userId:"user-a",token:"fixture-token"};
  assert.equal(saveImageJob(s,job),true);assert.deepEqual(readImageJob(s,"user-a"),job);
  assert.equal(readImageJob(s,"user-b"),null);assert.equal(s.getItem(IMAGE_JOB_KEY),null);
  s.setItem(IMAGE_JOB_KEY,"{broken");assert.equal(readImageJob(s,"user-a"),null);assert.equal(s.getItem(IMAGE_JOB_KEY),null);
  s.setItem("pixform:multi-job","old");s.setItem("pixform:clothes:draft","private draft");s.setItem("unrelated:preference","keep");
  clearPixformTasks(s);assert.equal(s.length,1);assert.equal(s.getItem("unrelated:preference"),"keep");
  const unavailable={...s,setItem(){throw new Error("storage disabled")}};
  assert.equal(saveImageJob(unavailable,job),false);forgetImageJob(s);
});
