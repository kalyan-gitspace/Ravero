import './global.css';
import { Stack } from 'expo-router';
import { useFonts } from 'expo-font';
import { SafeAreaProvider } from 'react-native-safe-area-context';

export default function WebRootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    AtWriter: require('../assets/fonts/atwriter.ttf'),
    Digital7: require('../assets/fonts/digital-7.ttf'),
  });

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: '#FFFFFF' } }} />
    </SafeAreaProvider>
  );
}
