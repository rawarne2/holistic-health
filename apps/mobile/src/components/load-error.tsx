import { Button } from '@/components/button';
import { ThemedText } from '@/components/themed-text';
import { useAskAgain } from '@/hooks/use-ask-again';

/** Why something is not here, and a button that asks again for all that could not be loaded, so one tap is enough. */
export function LoadError({ message }: { message: string }) {
  const askAgain = useAskAgain();
  return (
    <>
      <ThemedText themeColor="danger">{message}</ThemedText>
      <Button label="Try again" kind="secondary" onPress={askAgain} />
    </>
  );
}
