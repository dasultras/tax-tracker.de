import { StyledText, StyledView } from "@/components/StyledComponents";
import AuthProvider, { useAuth } from "@/context/AuthProvider";
import { useColorScheme } from "@/hooks/useColorScheme";
import { DarkTheme, DefaultTheme, ThemeProvider } from "@react-navigation/native";
import axios from "axios";
import { useFonts } from "expo-font";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { useEffect } from "react";
import { Pressable } from "react-native";
import "react-native-reanimated";
import "../styles/styles.css";
import LoadingPage from "./loading";

// Set up axios defaults.
axios.defaults.baseURL = process.env.EXPO_PUBLIC_API_URL || "http://localhost:5000/";
axios.defaults.timeout = 5000;

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorScheme();
  const [loaded] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
  });

  useEffect(() => {
    if (loaded) {
      SplashScreen.hideAsync();
    }
  }, [loaded]);

  if (!loaded) {
    return <LoadingPage />;
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <AuthProvider>
        <NavigationLayout />
      </AuthProvider>
    </ThemeProvider>
  );
}

export function NavigationLayout() {
  const { authState, onLogout } = useAuth();

  useEffect(() => {
    console.log("Auth state changed", authState);
  }, [authState]);

  return (
    <Stack>
      {authState?.authenticated ? (
        <Stack.Screen
          name="(tabs)"
          options={{
            headerRight: () => (
              <StyledView>
                <Pressable onPress={onLogout}>
                  <StyledText>Logout</StyledText>
                </Pressable>
              </StyledView>
            ),
          }}
        />
      ) : (
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      )}
      <Stack.Screen name="+not-found" options={{ headerShown: false }} />
    </Stack>
  );
}
