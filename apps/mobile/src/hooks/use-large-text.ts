import { useWindowDimensions } from 'react-native';

/** Whether text is set so large that things side by side no longer fit: stack them instead. */
export const useLargeText = (): boolean => useWindowDimensions().fontScale > 1.3;
