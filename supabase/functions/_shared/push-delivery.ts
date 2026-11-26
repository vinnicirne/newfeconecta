export interface PushInstallation {
  installation_id: string;
  token: string;
}

type Claim = 'claimed' | 'delivered' | 'busy' | 'unavailable';
type Result = 'delivered' | 'unregistered' | 'unavailable' | 'busy' | 'failed';

interface DeliveryActions {
  claim: (installation: PushInstallation, claimId: string) => Promise<Claim>;
  send: (token: string) => Promise<Response>;
  confirm: (installation: PushInstallation, claimId: string) => Promise<void>;
  release: (installation: PushInstallation, claimId: string) => Promise<void>;
  remove: (installation: PushInstallation) => Promise<void>;
}

export async function deliverToInstallations(installations: PushInstallation[], actions: DeliveryActions) {
  async function deliver(installation: PushInstallation): Promise<Result> {
    const claimId = crypto.randomUUID();
    const claim = await actions.claim(installation, claimId);
    if (claim !== 'claimed') return claim;

    const response = await actions.send(installation.token);
    if (response.ok) {
      await actions.confirm(installation, claimId);
      return 'delivered';
    }

    const result = await response.json().catch(() => null);
    const details = result?.error?.details;
    if (Array.isArray(details) && details.some(detail => detail?.errorCode === 'UNREGISTERED')) {
      await actions.remove(installation);
      return 'unregistered';
    }
    await actions.release(installation, claimId);
    return 'failed';
  }

  const totals: Record<Result, number> = { delivered: 0, unregistered: 0, unavailable: 0, busy: 0, failed: 0 };
  for (let offset = 0; offset < installations.length; offset += 4) {
    const results = await Promise.allSettled(installations.slice(offset, offset + 4).map(deliver));
    results.forEach(result => totals[result.status === 'fulfilled' ? result.value : 'failed']++);
  }
  return totals;
}
