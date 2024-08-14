import { StyledText, StyledView } from "@/components/StyledComponents";
import axios from "axios";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

export default function Photo() {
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
    <View className="m-10">
      <Text className="text-6xl font-bold dark:text-white">Photo</Text>
      <Text className="dark:text-white">{JSON.stringify(data)}</Text>
      <StyledView className={`mt-4 ${disabled && "opacity-75"}`}>
        <Pressable onPress={loadData} disabled={disabled}>
          <StyledText className="text-blue-500 underline">Reload</StyledText>
        </Pressable>
      </StyledView>
    </View>
  );
}
