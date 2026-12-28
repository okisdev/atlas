import assert from 'node:assert/strict';
import test from 'node:test';
import { again } from '../src/page/again.ts';

const failing = (times: number) => {
  let tries = 0;
  const load = async () => {
    tries++;
    if (tries <= times) throw new Error('not there');
    return 'here';
  };
  return { load, tries: () => tries };
};

test('a part that is not there yet is loaded again', async () => {
  const { load, tries } = failing(2);
  assert.equal(await again(load, [0, 0, 0]), 'here');
  assert.equal(tries(), 3);
});

test('a part that never comes is reported after the last try', async () => {
  const { load, tries } = failing(9);
  await assert.rejects(again(load, [0, 0]), /not there/);
  assert.equal(tries(), 3);
});
