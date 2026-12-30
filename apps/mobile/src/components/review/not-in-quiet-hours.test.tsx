import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { button, render, text, type Screen } from '@/test/render';

let mockAnswer: () => Promise<boolean>;
jest.mock('@/lib/quiet-hours', () => ({ inQuietHours: () => mockAnswer() }));

const { NotInQuietHours } = jest.requireActual<typeof import('./not-in-quiet-hours')>('./not-in-quiet-hours');

/** A page with one card, and another that comes later, as the week's food does on Progress after an arrow. */
function Page() {
  const [more, setMore] = useState(false);
  return (
    <>
      <NotInQuietHours>Weight</NotInQuietHours>
      <button aria-label="Week before" onClick={() => setMore(true)} />
      {more ? <NotInQuietHours>Food</NotInQuietHours> : null}
    </>
  );
}
/** An answer that takes a second. */
const slowly = (quiet: boolean) => () => new Promise<boolean>((resolve) => setTimeout(() => resolve(quiet), 1000));

let screen: Screen;
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  mockAnswer = async () => false;
  screen = await render(<Page />, { client: new QueryClient() });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

it('keeps a card on screen while another one asks', async () => {
  mockAnswer = slowly(false);
  await screen.press(button('Week before'));
  expect(text()).toBe('Weight');
  await screen.wait(1000);
  expect(text()).toBe('WeightFood');
});

it('hides both when the answer is now that it is quiet', async () => {
  mockAnswer = slowly(true);
  await screen.press(button('Week before'));
  await screen.wait(1000);
  expect(text()).toBe('');
});

it('shows nothing on a new visit until it is answered again', async () => {
  await screen.focus(false);
  mockAnswer = slowly(true);
  await screen.focus(true);
  expect(text()).toBe('');
  await screen.wait(1000);
  expect(text()).toBe('');
});
