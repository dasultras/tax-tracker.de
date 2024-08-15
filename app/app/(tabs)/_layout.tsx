import { TabBarIcon } from "@/components/navigation/TabBarIcon";
import { StyledLink } from "@/components/StyledComponents";
import { Colors } from "@/constants/Colors";
import { useAuth } from "@/context/AuthProvider";
import { useColorScheme } from "@/hooks/useColorScheme";
import { Ionicons } from "@expo/vector-icons";
import { Link, Redirect, Slot, Tabs } from "expo-router";
import React from "react";
import { Platform } from "react-native";

const styles = {
  authButton: "rounded-xl bg-blue-500 p-3 hover:opacity-60",
  headerTextLink: "no-underline hover:underline text-black dark:text-white",
};

export default function TabLayout() {
  const colorScheme = useColorScheme();
  const { authState, onLogout } = useAuth();

  if (!authState?.authenticated) return <Redirect href="/login" />;

  if (Platform.OS === "web") {
    return (
      <div>
        <header className="sticky top-0 z-40 flex w-full flex-col justify-between space-y-5 bg-neutral-200 p-5 text-black shadow-md shadow-black dark:bg-black dark:text-white md:flex-row md:items-center md:space-x-5">
          <div>
            <h1 className="w-full text-center text-2xl md:w-fit">Tax Tracker</h1>
          </div>

          <nav className="flex flex-row justify-center space-x-5 text-black dark:text-white">
            <Link className={styles.headerTextLink} href="/">
              Home
            </Link>
            <Link className={styles.headerTextLink} href="/photo">
              Photo
            </Link>
            <Link className={styles.headerTextLink} href="/explore">
              Explore
            </Link>
            <Link className={styles.headerTextLink} href="/settings">
              Settings
            </Link>
          </nav>

          <div className="flex justify-center space-x-20 md:space-x-4">
            {authState?.authenticated ? (
              <button className={styles.authButton} onClick={onLogout}>
                Logout
              </button>
            ) : (
              <StyledLink href="/(auth)/login" className={styles.authButton}>
                Login
              </StyledLink>
            )}
          </div>
        </header>
        <Slot />
        <footer>
          <div>
            <p>Tax Tracker</p>
            <p>2024</p>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <Tabs
      screenOptions={{
        tabBarStyle: { paddingVertical: 5, height: Platform.OS === "ios" ? 80 : 60 },
        tabBarActiveTintColor: Colors[colorScheme ?? "light"].tint,
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "home" : "home-outline"} color={color} size={32} />
          ),
        }}
      />
      <Tabs.Screen
        name="photo"
        options={{
          title: "Photo",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "phone-landscape" : "phone-landscape-outline"} color={color} size={32} />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Explore",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon name={focused ? "code-slash" : "code-slash-outline"} color={color} size={32} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: "Settings",
          tabBarIcon: ({ color, focused }) => (
            <Ionicons name={focused ? "settings" : "settings-outline"} color={color} size={32} />
          ),
        }}
      />
    </Tabs>
  );
}
