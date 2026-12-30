import { useState, type ReactNode } from 'react';
import { View } from 'react-native';

import { useQuietHours } from '@/hooks/use-quiet-hours';

/** What is about food or weight: in the quiet hours it is simply not here, and nothing says why. */
export function NotInQuietHours({ children }: { children: ReactNode }) {
  const quiet = useQuietHours();
  // Its height is kept while the answer is on its way, so coming back never moves the page.
  const [height, setHeight] = useState(0);
  if (quiet) return null;
  if (quiet === null) return <View style={{ height }} />;
  return <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)}>{children}</View>;
}
