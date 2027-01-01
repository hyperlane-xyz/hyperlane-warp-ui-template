import { ProtocolType } from '@hyperlane-xyz/utils';
import { describe, expect, test } from 'vitest';

import { isValidRecipientAddress } from './addresses';

describe('isValidRecipientAddress', () => {
  test('accepts valid Tron Base58Check addresses', () => {
    expect(isValidRecipientAddress('TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t', ProtocolType.Tron)).toBe(
      true,
    );
    expect(isValidRecipientAddress('TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL', ProtocolType.Tron)).toBe(
      true,
    );
  });

  test('rejects Tron addresses with invalid Base58Check checksums', () => {
    expect(isValidRecipientAddress('TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeX', ProtocolType.Tron)).toBe(
      false,
    );
    expect(isValidRecipientAddress('TNPeeaaFB7K9cmo4uQpdU32zGK8G1NYqeX', ProtocolType.Tron)).toBe(
      false,
    );
    expect(isValidRecipientAddress('T111111111111111111111111111111111', ProtocolType.Tron)).toBe(
      false,
    );
  });

  test('delegates non-Tron protocols to isValidAddress', () => {
    expect(
      isValidRecipientAddress(
        '0x1111111111111111111111111111111111111111',
        ProtocolType.Ethereum,
      ),
    ).toBe(true);
    expect(isValidRecipientAddress('not-an-address', ProtocolType.Ethereum)).toBe(false);
  });
});
