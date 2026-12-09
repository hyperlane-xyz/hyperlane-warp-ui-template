import { useEthereumAccount } from '@hyperlane-xyz/widgets/walletIntegrations/ethereum';
import { useQuery } from '@tanstack/react-query';
import { isAddress } from 'viem';

import { useMultiProvider } from '../../chains/hooks';

// Replaces the retired Chainalysis Sanctions Oracle (stopped updating March 2026).
// See https://eaglevirtual.com/api#chainalysis-migration
const SANCTIONS_CHECK_BASE = 'https://eaglevirtual.com/v1/check';

const SANCTIONS_TIMEOUT_MS = 5_000;

async function fetchIsSanctioned(address: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), SANCTIONS_TIMEOUT_MS);
  try {
    const res = await fetch(
      `${SANCTIONS_CHECK_BASE}/${encodeURIComponent(address)}?only=sanctions`,
      {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      },
    );
    if (!res.ok) throw new Error(`Sanctions check unavailable (${res.status})`);
    const payload: unknown = await res.json();
    if (typeof payload !== 'object' || payload === null) {
      throw new Error('Unexpected sanctions response');
    }
    const sanctions = (payload as Record<string, unknown>).sanctions;
    if (typeof sanctions !== 'object' || sanctions === null) {
      throw new Error('Missing sanctions payload');
    }
    const { complete, status } = sanctions as Record<string, unknown>;
    if (complete !== true) throw new Error('Sanctions lists could not be read');
    if (status === 'SANCTIONED') return true;
    if (status === 'NONE' || status === 'UNSANCTIONED') return false;
    throw new Error('Unexpected sanctions status');
  } finally {
    clearTimeout(timer);
  }
}

export function useIsAccountChainalysisSanctioned() {
  const multiProvider = useMultiProvider();
  const evmAddress = useEthereumAccount(multiProvider).addresses[0]?.address;
  const validAddress = evmAddress && isAddress(evmAddress) ? evmAddress : undefined;

  const sanctioned = useQuery({
    queryKey: ['sanctions', 'eagle-virtual', validAddress],
    queryFn: () => (validAddress ? fetchIsSanctioned(validAddress) : Promise.resolve(false)),
    enabled: !!validAddress,
    staleTime: 60 * 60 * 1000,
    retry: 1,
  });

  return !!sanctioned.data;
}
