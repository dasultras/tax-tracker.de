import { TabBarIcon } from "@/components/navigation/TabBarIcon";
import { Colors } from "@/constants/Colors";
import { useColorScheme } from "@/hooks/useColorScheme";
import { Link, Slot, Tabs } from "expo-router";
import React from "react";
import { Platform } from "react-native";

export default function TabLayout() {
  const colorScheme = useColorScheme();

  if (Platform.OS === "web") {
    return (
      <div>
        <header className="sticky top-0 z-40 flex w-full flex-col justify-between space-y-5 bg-black p-5 text-white shadow-md shadow-black md:flex-row md:items-center md:space-x-5 md:px-8">
          <div>
            <h1>Tax Tracker</h1>
          </div>

          <nav className="flex flex-row justify-center space-x-5">
            <Link href="/" className="dark:text-white  hover:underline">
              Home
            </Link>
            <Link className="dark:text-white  hover:underline" href="/photo">
              Photo
            </Link>
            <Link className="dark:text-white  hover:underline" href="/explore">
              Explore
            </Link>
          </nav>

          <div className="flex justify-center space-x-20 md:space-x-4">
            <p>Login / Logout</p>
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
        tabBarActiveTintColor: Colors[colorScheme ?? "light"].tint,
        headerShown: false,
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: "Home",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon
              name={focused ? "home" : "home-outline"}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="photo"
        options={{
          title: "Photo",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon
              name={focused ? "phone-landscape" : "phone-landscape-outline"}
              color={color}
            />
          ),
        }}
      />
      <Tabs.Screen
        name="explore"
        options={{
          title: "Explore",
          tabBarIcon: ({ color, focused }) => (
            <TabBarIcon
              name={focused ? "code-slash" : "code-slash-outline"}
              color={color}
            />
          ),
        }}
      />
    </Tabs>
  );
}
