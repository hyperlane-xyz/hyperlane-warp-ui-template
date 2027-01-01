import {
  addressToBytesTron,
  bytesToAddressTron,
  isValidAddress,
  ProtocolType,
} from '@hyperlane-xyz/utils';

/**
 * Validates recipient addresses with a strict Base58Check round-trip for Tron.
 * `@hyperlane-xyz/utils` currently validates Tron addresses by regex only,
 * so mistyped `T...` addresses can silently decode to scrambled bytes.
 */
export function isValidRecipientAddress(address: string, protocol: ProtocolType): boolean {
  if (!isValidAddress(address, protocol)) return false;
  if (protocol !== ProtocolType.Tron) return true;
  try {
    const bytes = addressToBytesTron(address);
    return bytes.length === 20 && bytesToAddressTron(bytes) === address;
  } catch {
    return false;
  }
}
