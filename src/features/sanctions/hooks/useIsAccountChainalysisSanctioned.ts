import { useEthereumAccount } from '@hyperlane-xyz/widgets/walletIntegrations/ethereum';
import { useQuery } from '@tanstack/react-query';
import { isAddress } from 'viem';

import { useMultiProvider } from '../../chains/hooks';

// Replaces the deprecated Chainalysis Sanctions Oracle (stopped updating March 2026).
// See https://eaglevirtual.com/api#chainalysis-migration
const SANCTIONS_BATCH_URL = 'https://verdict.eaglevirtual.com/v/batch';

type VerdictBatchResponse = {
  results?: Array<{
    valid?: boolean;
    sanctions_status?: 'sanctioned' | 'not_listed' | 'unavailable';
  }>;
};

async function fetchIsSanctioned(address: string): Promise<boolean> {
  const res = await fetch(SANCTIONS_BATCH_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain' },
    body: JSON.stringify({ addresses: [address] }),
  });
  if (!res.ok) throw new Error(`Sanctions check unavailable (${res.status})`);
  const data = (await res.json()) as VerdictBatchResponse;
  const item = data.results?.[0];
  if (!item || !item.valid || item.sanctions_status === 'unavailable') {
    throw new Error('Sanctions lists could not be read');
  }
  return item.sanctions_status === 'sanctioned';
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
