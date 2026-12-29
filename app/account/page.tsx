import type { Metadata } from "next";
import { headers } from "next/headers";
import Link from "next/link";
import { environment, billingReady } from "@/lib/cloudflare";
import { currentSession } from "@/lib/session";
import { balance, subscriptionCreditExpiry } from "@/lib/billing/credits";
import { accountSummary } from "@/lib/billing/account-summary";
import { PortalButton, SignInButton, SignOutButton } from "@/components/BillingAction";
export const dynamic="force-dynamic";
export const metadata:Metadata={title:"Your Account | Pixform",robots:{index:false,follow:false}};
function BillingDate({ value }: { value: number }) {
  return <time dateTime={new Date(value).toISOString()}>{new Intl.DateTimeFormat("en-US",{dateStyle:"medium",timeZone:"UTC"}).format(value)} (UTC)</time>;
}

export default async function Account() {
  const env=await environment();
  if(!billingReady(env))return <main id="main" className="legal wrap"><h1>Account setup is in progress.</h1></main>;
  const session=await currentSession(env,await headers());
  if(!session)return <main id="main" className="legal wrap"><h1>Sign in to view your account.</h1><SignInButton/></main>;
  const b=await balance(env,session.user.id);
  const expiry=await subscriptionCreditExpiry(env,session.user.id);
  const summary=accountSummary(b);
  const total=(b?.subscription_credits||0)+(b?.permanent_credits||0);
  const ledger=await env.DB.prepare("SELECT delta,reason,created_at FROM credit_ledger WHERE user_id=? ORDER BY created_at DESC LIMIT 20")
    .bind(session.user.id).all<{delta:number;reason:string;created_at:number}>();
  return <main id="main" className="account-page wrap">
    <div className="section-label">YOUR PIXFORM ACCOUNT</div><h1>{session.user.name}</h1>
    <div className="balance-card"><span>Available credits</span><strong>{total}</strong><p>{b?.subscription_credits||0} subscription · {b?.permanent_credits||0} permanent</p></div>
    <section className="account-summary" aria-label="Subscription and credit expiry">
      <h2>Your plan and credits</h2><dl>
        <div><dt>Plan</dt><dd>{summary.plan}</dd></div>
        <div><dt>Subscription status</dt><dd>{summary.status}{!!b?.cancel_at_period_end&&" · Renewal canceled"}</dd></div>
        {summary.periodEnd&&<div><dt>{summary.periodLabel}</dt><dd><BillingDate value={summary.periodEnd}/></dd></div>}
        <div><dt>Subscription credit expiry</dt><dd>{expiry?<BillingDate value={expiry}/>:b?.subscription_credits?"Expiry unavailable. Check Manage billing or contact support.":"No subscription credits"}</dd></div>
        <div><dt>Permanent credit expiry</dt><dd>No expiry — includes welcome credits and one-time packs.</dd></div>
      </dl>
      {expiry&&expiry<=Date.now()&&<p>This credit period has ended. Billing updates may still be pending; check Manage billing for the latest status.</p>}
      {b?.plan_key==="pro_monthly_v1"&&<p>Monthly subscription credits reset with each paid renewal. Unused credits do not roll over.</p>}
      {b?.plan_key==="pro_yearly_v1"&&<p>Annual credits are issued together after payment and expire at the end of their annual term.</p>}
      <p>Canceling renewal leaves the current paid period in place. Permanent credits remain available.</p>
    </section>
    <div className="account-actions"><Link className="dark-button" href="/pricing">Add credits</Link>{b?.stripe_customer_id&&<PortalButton/>}<SignOutButton/></div>
    <h2>Recent credit activity</h2><div className="ledger">{ledger.results.map((row,i)=><div key={`${row.created_at}-${i}`}><span>{row.reason.replaceAll("_"," ")}</span><strong className={row.delta>0?"positive":""}>{row.delta>0?"+":""}{row.delta}</strong><time>{new Date(row.created_at).toLocaleDateString("en-US")}</time></div>)}</div>
  </main>;
}
