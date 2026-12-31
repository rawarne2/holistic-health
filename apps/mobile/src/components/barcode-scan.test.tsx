import { afterEach, beforeEach, expect, it, jest } from '@jest/globals';
import { QueryClient } from '@tanstack/react-query';

import { button, render, text, type Screen } from '@/test/render';

const mockFind = jest.fn<(code: string) => Promise<{ status: string }>>();
jest.mock('@/lib/foods', () => ({ findFoodByBarcode: (code: string) => mockFind(code) }));
jest.mock('expo-camera', () => ({ CameraView: () => null, useCameraPermissions: () => [{ granted: true }, () => undefined] }));
jest.mock('@/components/portion-sheet', () => ({ PortionSheet: () => null }));
jest.mock('@/ctx/tray', () => ({ useTray: () => ({ dispatch: () => undefined }) }));
const mockReplace = jest.fn();
Object.assign(jest.requireMock<object>('expo-router'), { router: { replace: mockReplace, back: () => undefined } });

const { default: BarcodeScanScreen } = jest.requireActual<typeof import('@/app/barcode-scan')>('@/app/barcode-scan');

let screen: Screen;
beforeEach(() => {
  mockReplace.mockReset();
  jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
});
afterEach(async () => {
  await screen.close();
  jest.useRealTimers();
});

const lookUp = async (status: string) => {
  mockFind.mockResolvedValue({ status });
  screen = await render(<BarcodeScanScreen />, { client: new QueryClient() });
  await screen.type('Barcode digits', '036000291452');
  await screen.press(button('Look up'));
};
const LABEL_SCAN = { pathname: '/label-scan', params: { barcode: '0036000291452' } };

it('goes on with the label when a barcode cannot be looked up, such as after many lookups in a day', async () => {
  await lookUp('unavailable');
  // True also when Open Food Facts was not asked at all.
  expect(text()).toContain("Couldn't look up 0036000291452 right now. Try again later, or scan the label instead.");
  await screen.press(button('Scan label'));
  expect(mockReplace).toHaveBeenCalledWith(LABEL_SCAN);
});

it('goes straight to the label when nobody knows the barcode', async () => {
  await lookUp('not_found');
  expect(mockReplace).toHaveBeenCalledWith(LABEL_SCAN);
});
