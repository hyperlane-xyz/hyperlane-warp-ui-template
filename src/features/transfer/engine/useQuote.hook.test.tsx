// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { routerClient } from '../../api/RouterClient';
import type { MaxQuoteResponse, QuoteResponse } from '../../api/types';
import type { UiToken } from '../../tokens/types';
import type { TransferFormValues } from './types';
import { useQuote } from './useQuote';

const { TOKEN_A, TOKEN_B, tokensByChain } = vi.hoisted(() => {
  const tokenA = '0x1111111111111111111111111111111111111111';
  const tokenB = '0x2222222222222222222222222222222222222222';
  const uiToken = (chainId: number, address: string, symbol: string): UiToken => ({
    chainId,
    address,
    symbol,
    decimals: 0,
    isNative: false,
    isBridgeToken: true,
    isPoolToken: false,
    canBridge: true,
    canSwap: false,
    bridgeSymbols: [symbol],
    warpRouteIds: [],
    chainName: `chain${chainId}`,
    name: symbol,
    addressOrDenom: address,
  });
  const byChain = new Map<number, UiToken[]>(
    [1, 2, 3].map((chainId) => [
      chainId,
      [uiToken(chainId, tokenA, 'TKA'), uiToken(chainId, tokenB, 'TKB')],
    ]),
  );
  return { TOKEN_A: tokenA, TOKEN_B: tokenB, tokensByChain: byChain };
});

vi.mock('../../api/RouterClient', () => ({
  routerClient: { quote: vi.fn(), maxQuote: vi.fn() },
}));

vi.mock('../../api/hooks', () => {
  const chainsResponse = {
    chains: [1, 2, 3].map((id) => ({ id, protocol: 'ethereum' })),
  };
  return { useChains: () => ({ data: chainsResponse, isError: false }) };
});

vi.mock('../../tokens/hooks', () => {
  const noTokens: UiToken[] = [];
  return {
    useTokens: (query: { chain?: number }) => ({
      data: (query.chain != null && tokensByChain.get(query.chain)) || noTokens,
      isLoading: false,
      error: null,
    }),
  };
});

vi.mock('../../store', () => {
  const state = {
    chainMetadata: {},
    chainAddresses: {},
    registryWarpRoutes: {},
    multiProvider: undefined,
  };
  return { useStore: <T,>(selector: (s: typeof state) => T): T => selector(state) };
});

vi.mock('../../warpRoutes/registryWarpRoutes', () => ({
  resolveQuotedRouteTokens: async () => ({}),
}));

const SENDER = '0x3333333333333333333333333333333333333333';
const RECIPIENT = '0x4444444444444444444444444444444444444444';
const OTHER_RECIPIENT = '0x5555555555555555555555555555555555555555';

const quoteMock = vi.mocked(routerClient.quote);
const maxQuoteMock = vi.mocked(routerClient.maxQuote);

function formValues(overrides: Partial<TransferFormValues> = {}): TransferFormValues {
  return {
    srcChain: 1,
    dstChain: 2,
    srcToken: TOKEN_A,
    dstToken: TOKEN_A,
    amount: '1',
    recipient: RECIPIENT,
    slippageBps: 100,
    ...overrides,
  };
}

// expiresAt grows with every call so each response is distinguishable.
function nextQuoteResponse(): QuoteResponse {
  return {
    routes: [],
    expiresAt: Math.floor(Date.now() / 1000) + 60 + quoteMock.mock.calls.length,
  };
}

function maxQuoteResponse(amount: string): MaxQuoteResponse {
  return {
    amount,
    expiresAt: Math.floor(Date.now() / 1000) + 600,
    routes: [
      {
        steps: [],
        output: amount,
        outputMin: amount,
        executionKind: 'warpDirect',
        connection: null,
        gas: { originGas: '0', destGas: '0' },
        tx: null,
        approval: null,
        sourceTransactionFee: { amount: '0', gasUnits: '0' },
      },
    ],
  };
}

function requestedSalts() {
  return quoteMock.mock.calls.map(([request]) => request.commitmentSalt);
}

function requestedAmounts() {
  return quoteMock.mock.calls.map(([request]) => request.amount);
}

function renderUseQuote(initialValues: TransferFormValues) {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return renderHook((values: TransferFormValues) => useQuote({ values, sender: SENDER }), {
    initialProps: initialValues,
    wrapper,
  });
}

beforeEach(() => {
  quoteMock.mockReset();
  quoteMock.mockImplementation(async () => nextQuoteResponse());
  maxQuoteMock.mockReset();
});

afterEach(() => {
  cleanup();
});

describe('useQuote commitment salt', () => {
  test('a quote refetch before any send reuses the salt', async () => {
    const { result } = renderUseQuote(formValues());
    await waitFor(() => expect(result.current.data).toBeDefined());

    await act(() => result.current.refetch());

    const [saltOfFirstQuote, saltOfRefetch] = requestedSalts();
    expect(requestedSalts()).toHaveLength(2);
    expect(saltOfFirstQuote).toMatch(/^0x[0-9a-f]{64}$/);
    expect(saltOfRefetch).toBe(saltOfFirstQuote);
  });

  test('editing amount, recipient and slippage before a send keeps the salt', async () => {
    const { rerender } = renderUseQuote(formValues());
    await waitFor(() => expect(requestedSalts()).toHaveLength(1));

    rerender(formValues({ amount: '2' }));
    await waitFor(() => expect(requestedSalts()).toHaveLength(2));
    rerender(formValues({ amount: '2', recipient: OTHER_RECIPIENT }));
    await waitFor(() => expect(requestedSalts()).toHaveLength(3));
    rerender(formValues({ amount: '2', recipient: OTHER_RECIPIENT, slippageBps: 50 }));
    await waitFor(() => expect(requestedSalts()).toHaveLength(4));

    const distinctSaltsAcrossEdits = new Set(requestedSalts());
    expect(distinctSaltsAcrossEdits.size).toBe(1);
  });

  test('after a send is submitted the next quote uses a new salt and the earlier quote is not returned', async () => {
    const { result } = renderUseQuote(formValues());
    await waitFor(() => expect(result.current.data).toBeDefined());
    const pendingQuote = Promise.withResolvers<QuoteResponse>();
    quoteMock.mockImplementationOnce(() => pendingQuote.promise);

    act(() => result.current.markSendSubmitted());

    const dataRightAfterSubmit = result.current.data;
    expect(dataRightAfterSubmit).toBeUndefined();
    await waitFor(() => expect(requestedSalts()).toHaveLength(2));

    const [saltBeforeSubmit, saltAfterSubmit] = requestedSalts();
    const dataWhileNewQuotePending = result.current.data;
    expect(saltAfterSubmit).not.toBe(saltBeforeSubmit);
    expect(dataWhileNewQuotePending).toBeUndefined();

    const quoteAfterSubmit = nextQuoteResponse();
    await act(async () => pendingQuote.resolve(quoteAfterSubmit));
    await waitFor(() => expect(result.current.data).toEqual(quoteAfterSubmit));
  });

  test('three consecutive submissions each move to a new salt', async () => {
    const { result } = renderUseQuote(formValues());
    await waitFor(() => expect(requestedSalts()).toHaveLength(1));

    act(() => result.current.markSendSubmitted());
    await waitFor(() => expect(requestedSalts()).toHaveLength(2));
    act(() => result.current.markSendSubmitted());
    await waitFor(() => expect(requestedSalts()).toHaveLength(3));
    act(() => result.current.markSendSubmitted());
    await waitFor(() => expect(requestedSalts()).toHaveLength(4));

    const distinctSalts = new Set(requestedSalts());
    expect(distinctSalts.size).toBe(4);
  });

  test('after a submission, changing the amount and back does not return the earlier quote', async () => {
    const { result, rerender } = renderUseQuote(formValues({ amount: '1' }));
    await waitFor(() => expect(result.current.data).toBeDefined());
    const quoteBeforeSubmit = result.current.data;

    act(() => result.current.markSendSubmitted());
    rerender(formValues({ amount: '2' }));
    await waitFor(() => expect(requestedAmounts()).toContain(2n));
    rerender(formValues({ amount: '1' }));

    const dataOnReturnToFirstAmount = result.current.data;
    expect(dataOnReturnToFirstAmount).not.toEqual(quoteBeforeSubmit);
    await waitFor(() => expect(result.current.data).toBeDefined());
    const settledDataForFirstAmount = result.current.data;
    expect(settledDataForFirstAmount).not.toEqual(quoteBeforeSubmit);
  });

  const intentChanges: { name: string; change: Partial<TransferFormValues> }[] = [
    { name: 'source chain', change: { srcChain: 3 } },
    { name: 'destination chain', change: { dstChain: 3 } },
    { name: 'source token', change: { srcToken: TOKEN_B } },
    { name: 'destination token', change: { dstToken: TOKEN_B } },
  ];
  for (const { name, change } of intentChanges) {
    test(`changing the ${name} draws a new salt`, async () => {
      const { rerender } = renderUseQuote(formValues());
      await waitFor(() => expect(requestedSalts()).toHaveLength(1));

      rerender(formValues(change));
      await waitFor(() => expect(requestedSalts()).toHaveLength(2));

      const [saltBeforeChange, saltAfterChange] = requestedSalts();
      expect(saltAfterChange).not.toBe(saltBeforeChange);
    });
  }

  test('a max quote requested before a submission is not served after it', async () => {
    const maxQuote = maxQuoteResponse('900');
    maxQuoteMock.mockResolvedValue(maxQuote);
    const { result, rerender } = renderUseQuote(formValues());
    await waitFor(() => expect(result.current.canRequestMaxQuote).toBe(true));

    await act(() => result.current.requestMaxQuote());
    rerender(formValues({ amount: '900' }));
    await waitFor(() => expect(result.current.data).toEqual(maxQuote));
    const quoteRequestsBeforeSubmit = requestedSalts().length;
    const [maxQuoteSalt] = maxQuoteMock.mock.calls.map(([request]) => request.commitmentSalt);
    expect(maxQuoteSalt).toMatch(/^0x[0-9a-f]{64}$/);

    act(() => result.current.markSendSubmitted());

    const dataRightAfterSubmit = result.current.data;
    expect(dataRightAfterSubmit).not.toEqual(maxQuote);
    await waitFor(() => expect(requestedSalts()).toHaveLength(quoteRequestsBeforeSubmit + 1));
    const saltAfterSubmit = requestedSalts().at(-1);
    expect(saltAfterSubmit).not.toBe(maxQuoteSalt);
    await waitFor(() => expect(result.current.data).toBeDefined());
    const settledDataAfterSubmit = result.current.data;
    expect(settledDataAfterSubmit).not.toEqual(maxQuote);
  });
});
