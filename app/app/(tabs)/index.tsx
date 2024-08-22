import { HelloWave } from "@/components/HelloWave";
import ParallaxScrollView from "@/components/ParallaxScrollView";
import { StyledText, StyledView } from "@/components/StyledComponents";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import axios from "axios";
import { useEffect, useState } from "react";
import { Image, Pressable, StyleSheet, Text } from "react-native";

export default function HomeScreen() {
  const [data, setData] = useState({});
  const [disabled, setDisabled] = useState(false);

  async function loadData() {
    setDisabled(true);
    try {
      const res = await axios.get("/user");
      setData(res.data);
    } catch (err) {
      console.error(err);
    }
    const timeout = setTimeout(() => {
      setDisabled(false);
    }, 5000);
    return () => clearTimeout(timeout);
  }

  useEffect(() => {
    loadData();
  }, []);

  return (
    <ParallaxScrollView
      headerBackgroundColor={{ light: "#A1CEDC", dark: "#1D3D47" }}
      headerImage={<Image source={require("@/assets/images/partial-react-logo.png")} style={styles.reactLogo} />}
    >
      <ThemedView style={styles.titleContainer}>
        <ThemedText type="title">Welcome!</ThemedText>
        <HelloWave />
      </ThemedView>

      <Text className="dark:text-white">{JSON.stringify(data)}</Text>
      <StyledView className={`mt-4 ${disabled && "opacity-75"}`}>
        <Pressable onPress={loadData} disabled={disabled}>
          <StyledText className="text-blue-500 underline">Reload</StyledText>
        </Pressable>
      </StyledView>
    </ParallaxScrollView>
  );
}

const styles = StyleSheet.create({
  titleContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  reactLogo: {
    height: 178,
    width: 290,
    bottom: 0,
    left: 0,
    position: "absolute",
  },
});
