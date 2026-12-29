// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { AppState } from '../../store';
import type { UiToken } from '../../tokens/types';
import { TransferForm } from './TransferForm';
import type {
  AugmentedQuote,
  AugmentedRoute,
  TransferFormValues,
  TransferHistoryItem,
} from './types';
import type { useTransfer } from './useTransfer';
import { validateQuote } from './validate';

const fixture = vi.hoisted(() => {
  const sender = '0x1111111111111111111111111111111111111111';
  const recipient = '0x2222222222222222222222222222222222222222';
  const address = '0x3333333333333333333333333333333333333333';
  const tokens: UiToken[] = [1, 2].map((chainId) => ({
    chainId,
    address,
    symbol: 'TEST',
    decimals: 0,
    isNative: false,
    isBridgeToken: true,
    isPoolToken: false,
    canBridge: true,
    canSwap: true,
    bridgeSymbols: ['TEST'],
    warpRouteIds: [],
    chainName: `chain${chainId}`,
    name: 'Test token',
    addressOrDenom: address,
  }));
  const tokenMap = new Map(tokens.map((token) => [`${token.chainId}-${address}`, token]));
  const values: TransferFormValues = {
    srcChain: 1,
    dstChain: 2,
    srcToken: address,
    dstToken: address,
    amount: '100',
    recipient,
    slippageBps: 100,
  };
  const route: AugmentedRoute = {
    raw: {
      steps: [
        {
          type: 'swap',
          chain: 2,
          dex: 'test',
          tokenIn: address,
          tokenOut: address,
          amountIn: '100',
          amountOut: '100',
          path: [address],
          poolCount: 1,
        },
      ],
      output: '100',
      outputMin: '99',
      executionKind: 'universalRouter',
      connection: null,
      gas: { originGas: '100000', destGas: '100000' },
      tx: { to: address, data: '0x12345678', value: '0' },
      approval: null,
      sourceTransactionFee: { amount: '0', gasUnits: '100000' },
    },
    hasFixedOutput: false,
    feeBreakdown: { components: [], originGas: 100000n, destGas: 100000n },
  };
  const expiresAt = Math.floor(Date.now() / 1000) + 3600;
  const quote: AugmentedQuote = {
    routes: [route],
    raw: { routes: [route.raw], expiresAt },
    expiresAt,
  };
  const store: Pick<
    AppState,
    | 'preparingTransfer'
    | 'activeTransferTransactionId'
    | 'transactionHistory'
    | 'addTransferTransaction'
    | 'setSelectedTransactionId'
    | 'setPreparingTransfer'
    | 'setActiveTransferTransactionId'
    | 'updateTransferTransactionStatus'
    | 'setTransferLoading'
  > = {
    preparingTransfer: null,
    activeTransferTransactionId: null,
    transactionHistory: [],
    addTransferTransaction: vi.fn(() => 'transfer-1'),
    setSelectedTransactionId: vi.fn(),
    setPreparingTransfer: vi.fn((item: TransferHistoryItem | null) => {
      store.preparingTransfer = item;
    }),
    setActiveTransferTransactionId: vi.fn((id: string | null) => {
      store.activeTransferTransactionId = id;
    }),
    updateTransferTransactionStatus: vi.fn(),
    setTransferLoading: vi.fn(),
  };
  return {
    sender,
    recipient,
    tokenMap,
    values,
    route,
    quote,
    store,
    execute: vi.fn<ReturnType<typeof useTransfer>['execute']>(),
    markSendSubmitted: vi.fn<() => void>(),
    provider: {
      tryGetChainName: (id: number) => `chain${id}`,
      tryGetChainMetadata: (chainName: string) => ({ displayName: chainName }),
      tryGetProtocol: () => 'ethereum',
      getViemProvider: () => ({ getCode: async () => '0x' }),
    },
  };
});

vi.mock('./useQuote', () => ({
  useQuote: () => ({
    quote: fixture.quote,
    data: fixture.quote.raw,
    isLoading: false,
    isExpired: false,
    isQuoteSettled: true,
    isRouteDataUnavailable: false,
    canRequestMaxQuote: false,
    isMaxQuoteLoading: false,
    sourceTokenDecimals: 0,
    markSendSubmitted: fixture.markSendSubmitted,
  }),
}));
vi.mock('./useTransfer', () => ({
  useTransfer: () => ({ execute: fixture.execute, error: null }),
}));
vi.mock('./useFormInitialValues', () => ({ useFormInitialValues: () => fixture.values }));
vi.mock('./validate', () => ({
  validateTransferForm: vi.fn(async () => null),
  validateQuote: vi.fn(() => null),
}));
vi.mock('../../store', () => ({
  TransactionHistoryItemType: { Transfer: 'transfer' },
  useStore: Object.assign(
    <T,>(selector: (state: typeof fixture.store) => T) => selector(fixture.store),
    { getState: () => fixture.store },
  ),
}));
vi.mock('../../tokens/hooks', () => ({
  useTokenByKeyMap: () => fixture.tokenMap,
  getTokenByKeyFromMap: (map: Map<string, UiToken>, key: string | undefined) =>
    key ? map.get(key) : undefined,
}));
vi.mock('../../tokens/useTokenPrice', () => ({
  useTokenPrices: () => undefined,
  useTokenUsdValue: () => null,
  useFreshTokenUsdValue: () => null,
}));
vi.mock('../../chains/hooks', () => ({
  useMultiProvider: () => fixture.provider,
  useChainProtocol: () => 'ethereum',
}));
vi.mock('../../api/hooks', () => {
  const data = { chains: [1, 2].map((id) => ({ id, protocol: 'ethereum' })) };
  return { useChains: () => ({ data }) };
});
vi.mock('@hyperlane-xyz/widgets/walletIntegrations/multiProtocol', () => ({
  useAccounts: () => ({ accounts: [] }),
  getAccountAddressAndPubKey: () => ({ address: fixture.sender }),
  getAccountAddressForChain: () => fixture.recipient,
  useAccountAddressForChain: () => fixture.sender,
  useConnectFns: () => ({}),
}));
vi.mock('@starknet-react/core', () => ({ useAccount: () => ({ account: undefined }) }));
vi.mock('../../balances/hooks', () => ({ useTokenBalance: () => ({ data: 1000n }) }));
vi.mock('../../balances/read', () => ({ readBalance: async () => 1n }));
vi.mock('../../analytics/utils', () => ({
  trackTransferValidationFailed: vi.fn(),
  trackUnsupportedRouteEvent: vi.fn(),
  trackEvent: vi.fn(),
}));
vi.mock('../../../components/toast/useToastError', () => ({ useToastError: () => undefined }));
vi.mock('../../tokens/TokenSelectField', () => ({ TokenSelectField: () => null }));
vi.mock('../../wallet/WalletDropdown', () => ({ WalletDropdown: () => null }));
vi.mock('../../wallet/WalletConnectionWarning', () => ({ WalletConnectionWarning: () => null }));
vi.mock('./FeeSectionButton', () => ({ FeeSectionButton: () => null }));

function renderForm() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <TransferForm />
    </QueryClientProvider>,
  );
}

async function enterReview() {
  renderForm();
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Continue' }).hasAttribute('disabled')).toBe(false);
  });
  fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
  return screen.findByRole('button', { name: /^Send to / });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(validateQuote).mockReturnValue(null);
  fixture.store.preparingTransfer = null;
  fixture.store.activeTransferTransactionId = null;
});

afterEach(cleanup);

describe('TransferForm commitment salt submission', () => {
  test.each(['success', 'rejected execute'])(
    'calls markSendSubmitted before execute: %s',
    async (outcome) => {
      const events: string[] = [];
      const pending = Promise.withResolvers<void>();
      fixture.markSendSubmitted.mockImplementation(() => {
        events.push('submitted');
      });
      fixture.execute.mockImplementation(() => {
        events.push('execute');
        return pending.promise;
      });

      const send = await enterReview();
      expect(fixture.markSendSubmitted).not.toHaveBeenCalled();
      fireEvent.click(send);

      try {
        await waitFor(() => expect(fixture.execute).toHaveBeenCalledOnce());
        // Assert outside execute: TransferForm catches execution errors, including assertions.
        expect(events).toEqual(['submitted', 'execute']);
        expect(fixture.execute.mock.calls[0]?.[0].route).toBe(fixture.route);
      } finally {
        await act(async () => {
          if (outcome === 'success') pending.resolve();
          else pending.reject(new Error(outcome));
        });
      }

      await waitFor(() => expect(fixture.store.setTransferLoading).toHaveBeenLastCalledWith(false));
      expect(fixture.markSendSubmitted).toHaveBeenCalledOnce();
    },
  );

  test('does not consume a salt when send-time validation fails', async () => {
    const send = await enterReview();
    vi.mocked(validateQuote).mockReturnValue({ form: 'Quote expired before send' });

    fireEvent.click(send);

    await screen.findByRole('button', { name: 'Quote expired before send' });
    expect(validateQuote).toHaveBeenCalledOnce();
    expect(fixture.markSendSubmitted).not.toHaveBeenCalled();
    expect(fixture.execute).not.toHaveBeenCalled();
    expect(fixture.store.addTransferTransaction).not.toHaveBeenCalled();
  });
});
