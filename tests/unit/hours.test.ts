import { it, expect } from 'vitest';
import { parseHours } from '../../src/domain/hours';

it.each([
  ['2', 2], ['8시간', 8], [' 1시간 ', 1], ['1시간30분', 1.5], ['1.5', 1.5], ['4 시간', 4],
  ['', null], ['가', null], ['2.3', null],
])('parseHours(%j) → %j', (input, expected) => {
  expect(parseHours(input as string)).toBe(expected);
});
