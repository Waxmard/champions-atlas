import assert from 'node:assert/strict';
import test from 'node:test';
import { lockBodyScroll } from '../src/lib/dialog-scroll-lock.ts';

test('releasing the lock clears an overflow left on the body by a closing menu', () => {
  const style = {
    position: '',
    top: '',
    left: '',
    width: '',
    overflow: 'hidden',
  };
  let scrolledTo;
  globalThis.window = {
    scrollX: 0,
    scrollY: 120,
    scrollTo: (...position) => (scrolledTo = position),
  };
  globalThis.document = { body: { style } };

  lockBodyScroll()();

  assert.deepEqual(style, {
    position: '',
    top: '',
    left: '',
    width: '',
    overflow: '',
  });
  assert.deepEqual(scrolledTo, [0, 120]);
});

test('the body stays locked until every overlapping lock is released', () => {
  const original = {
    position: 'relative',
    top: '1px',
    left: '2px',
    width: '50%',
    overflow: '',
  };
  const style = { ...original };
  const scrolls = [];
  globalThis.window = {
    scrollX: 0,
    scrollY: 120,
    scrollTo: (...position) => scrolls.push(position),
  };
  globalThis.document = { body: { style } };

  const releaseOld = lockBodyScroll();
  window.scrollY = 0;
  const releaseNew = lockBodyScroll();
  releaseOld();
  releaseOld();

  assert.equal(style.position, 'fixed');
  assert.equal(style.top, '-120px');
  assert.deepEqual(scrolls, []);

  releaseNew();

  assert.deepEqual(style, original);
  assert.deepEqual(scrolls, [[0, 120]]);
});
