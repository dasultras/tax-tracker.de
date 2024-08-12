import * as ImagePicker from "expo-image-picker";
import React, { useState } from "react";
import { Alert, Button, Image, Text, View } from "react-native";

export default function Cam() {
  const [source, setSource] = useState<string | undefined>();
  const [hasPermission, setHasPermission] = useState<boolean | null>(null);

  async function requestCameraPermission() {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    setHasPermission(status === "granted");
    if (status !== "granted") {
      Alert.alert(
        "Permission Denied",
        "Camera access is required to take pictures.",
        [{ text: "OK" }]
      );
    }
  }

  async function handleCapture() {
    if (hasPermission === null) {
      await requestCameraPermission();
    }

    if (hasPermission) {
      let result = await ImagePicker.launchCameraAsync({
        mediaTypes: ImagePicker.MediaTypeOptions.Images,
        allowsEditing: true,
        aspect: [4, 3],
        quality: 1,
      });

      if (!result.canceled) {
        setSource(result.assets[0].uri);
      }
    }
  }

  return (
    <View>
      <Text>Capture your image</Text>
      {source && (
        <Image source={{ uri: source }} style={{ width: 200, height: 200 }} />
      )}

      <Button title="Take an Image" onPress={handleCapture} />
    </View>
  );
}
