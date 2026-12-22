import { Platform } from 'react-native';
import { PilotHomeMap as NativePilotHomeMap } from './PilotHomeMap.native';
import { PilotHomeMap as WebPilotHomeMap } from './PilotHomeMap.web';

export function PilotHomeMap({ recenterSignal = 0 }: { recenterSignal?: number }) {
  if (Platform.OS === 'web') {
    return <WebPilotHomeMap recenterSignal={recenterSignal} />;
  }
  return <NativePilotHomeMap recenterSignal={recenterSignal} />;
}
