import { describe, expect, test } from 'vitest';

import { parseFiniteEnvNumber } from './config';

const ENV_NAME = 'NEXT_PUBLIC_TEST_NUMBER';

describe('parseFiniteEnvNumber', () => {
  test('uses fallback when env is missing or empty', () => {
    expect(parseFiniteEnvNumber(ENV_NAME, undefined, 42)).toBe(42);
    expect(parseFiniteEnvNumber(ENV_NAME, '', 42)).toBe(42);
  });

  test('parses finite number strings', () => {
    expect(parseFiniteEnvNumber(ENV_NAME, '123.5', 42)).toBe(123.5);
  });

  test('preserves zero and negative values', () => {
    expect(parseFiniteEnvNumber(ENV_NAME, '0', 42)).toBe(0);
    expect(parseFiniteEnvNumber(ENV_NAME, '-1', 42)).toBe(-1);
  });

  test('throws on non-finite values', () => {
    for (const value of ['abc', 'NaN', 'Infinity']) {
      expect(() => parseFiniteEnvNumber(ENV_NAME, value, 42)).toThrow(
        `${ENV_NAME} must be a finite number`,
      );
    }
  });
});
