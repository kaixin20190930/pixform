// Only account-scoped secret keys are supported by this integration.
export function stripeKeyLiveMode(key: string): boolean | null {
  if (/^(sk|rk)_live_\S+$/.test(key)) return true;
  if (/^(sk|rk)_test_\S+$/.test(key)) return false;
  return null;
}
