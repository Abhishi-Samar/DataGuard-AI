import { describe, expect, it } from 'vitest';
import { formatCell, formatDelta, formatScore, isCellNull, parseScalarInput } from '../lib/format';

describe('format helpers', () => {
  it('formats scores and deltas to 2 decimals matching backend reports', () => {
    expect(formatScore(95.45)).toBe('95.45');
    expect(formatScore(100)).toBe('100.00');
    expect(formatDelta(96.45, 95.45)).toBe('+1.00');
    expect(formatDelta(94.45, 95.45)).toBe('-1.00');
    expect(formatDelta(95.45, 95.45)).toBe('0.00');
  });

  it('parses scalar inputs safely including null, booleans and numbers', () => {
    expect(parseScalarInput('')).toBeNull();
    expect(parseScalarInput('null')).toBeNull();
    expect(parseScalarInput('true')).toBe(true);
    expect(parseScalarInput('false')).toBe(false);
    expect(parseScalarInput('42.5')).toBe(42.5);
    expect(parseScalarInput('Jaipur')).toBe('Jaipur');
  });

  it('detects null/blank cells cleanly', () => {
    expect(isCellNull(null)).toBe(true);
    expect(isCellNull('   ')).toBe(true);
    expect(isCellNull(0)).toBe(false);
    expect(formatCell(null)).toBe('null');
  });
});
