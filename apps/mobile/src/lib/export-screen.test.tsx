import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

const mockMake = jest.fn<(kind: string) => Promise<string>>();
const mockShare = jest.fn<(uri: string) => Promise<void>>();
const mockRemove = jest.fn();
jest.mock('@/lib/export-file', () => ({
  makeExport: (kind: string) => mockMake(kind),
  shareExport: (uri: string) => mockShare(uri),
  removeExports: () => mockRemove(),
}));
jest.mock('@/components/sheet-header', () => ({ SheetHeader: () => null }));

const { default: ExportDataScreen } = jest.requireActual<typeof import('@/app/export-data')>('@/app/export-data');

let screen: Screen;
beforeEach(async () => {
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
  mockMake.mockReset().mockResolvedValue('file:///a');
  mockShare.mockReset().mockResolvedValue(undefined);
  mockRemove.mockReset();
  screen = await render(<ExportDataScreen />, { client: new QueryClient() });
});
afterEach(() => {
  jest.useRealTimers();
});

describe('the export screen', () => {
  it('says what is in the file and that it is private, and makes nothing by itself', async () => {
    expect(text()).toContain('The file is private');
    expect(text()).toContain('The chat with the coach');
    expect(mockMake).not.toHaveBeenCalled();
    await screen.close();
  });

  it('removes old files when it opens and its own when it closes, not while sharing', async () => {
    expect(mockRemove).toHaveBeenCalledTimes(1);
    await screen.press(button('Export everything'));
    expect(mockMake).toHaveBeenCalledWith('everything');
    expect(mockShare).toHaveBeenCalledWith('file:///a');
    expect(mockRemove).toHaveBeenCalledTimes(1);
    await screen.close();
    expect(mockRemove).toHaveBeenCalledTimes(2);
  });

  it('shares nothing, and keeps no file, when it was closed while the file was being made', async () => {
    let finish = (_uri: string) => {};
    mockMake.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await screen.press(button('Food'));
    await screen.close();
    finish('file:///late');
    await jest.advanceTimersByTimeAsync(1);
    expect(mockShare).not.toHaveBeenCalled();
    expect(mockRemove).toHaveBeenCalledTimes(3);
  });

  it('says so when it did not work, and can be tried again', async () => {
    mockMake.mockRejectedValueOnce(new Error('offline'));
    await screen.press(button('Export everything'));
    expect(text()).toContain('offline');
    await screen.press(button('Export everything'));
    expect(mockShare).toHaveBeenCalled();
    expect(text()).not.toContain('offline');
    await screen.close();
  });
});
