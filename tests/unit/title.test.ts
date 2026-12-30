import { expect, it } from 'vitest';
import { prTitle } from '../../shared/title';
it('makes a pull request title that ends cleanly', () => {
  expect(prTitle('The discount calculation in total() adds the discount to the subtotal instead of subtracting it, so all three tests fail.')).not.toMatch(/ so$|\s$/);
  expect(prTitle('`total()` adds the discount. More text.')).toBe('fix: total() adds the discount');
  expect(prTitle('word '.repeat(60)).length).toBeLessThanOrEqual(90);
});
