import type { Balance } from "./credits";

export function accountSummary(account: Balance | null, now = Date.now()) {
  const status = account?.subscription_status;
  const labels: Record<string, string> = {
    active: "Active", trialing: "Trial", past_due: "Payment overdue", unpaid: "Payment required",
    canceled: "Canceled", incomplete: "Payment incomplete", incomplete_expired: "Expired", paused: "Paused",
  };
  const plan = account?.plan_key === "pro_monthly_v1" ? "Pro Monthly"
    : account?.plan_key === "pro_yearly_v1" ? "Pro Annual"
    : account?.plan_key ? "Subscription" : "Free / credit packs";
  const end = account?.current_period_end || null;
  const periodLabel = end && end <= now ? "Last billing period ended"
    : account?.cancel_at_period_end ? "Cancellation takes effect"
    : status === "trialing" ? "Trial ends"
    : status === "active" ? "Next renewal" : "Billing period ends";
  return { plan, status: status ? labels[status] || "Check billing status" : "No subscription", periodLabel, periodEnd: end };
}
