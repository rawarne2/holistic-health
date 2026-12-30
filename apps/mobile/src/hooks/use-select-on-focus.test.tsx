import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';
import type { TextInputInstance } from 'react-native';

import { button, render, type Screen } from '@/test/render';

const { useSelectOnFocus } = jest.requireActual<typeof import('./use-select-on-focus')>('./use-select-on-focus');

const setSelection = jest.fn<(start: number, end: number) => void>();

function Field({ text }: { text: string }) {
  const { ref, select, cancel } = useSelectOnFocus(text);
  ref.current = { setSelection } as unknown as TextInputInstance;
  return (
    <>
      <button aria-label="focus" onClick={select} />
      <button aria-label="type" onClick={cancel} />
    </>
  );
}

let screen: Screen;
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  setSelection.mockReset();
  screen = await render(<Field text="12" />, { client: new QueryClient() });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

describe('useSelectOnFocus', () => {
  it('selects the whole text just after the tap has put its cursor', async () => {
    await screen.press(button('focus'));
    expect(setSelection).not.toHaveBeenCalled();
    jest.runAllTimers();
    expect(setSelection.mock.calls).toEqual([[0, 2]]);
  });

  it('leaves the text alone once you type or leave the field', async () => {
    await screen.press(button('focus'));
    await screen.press(button('type'));
    jest.runAllTimers();
    expect(setSelection).not.toHaveBeenCalled();
  });
});
