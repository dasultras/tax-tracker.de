import { StyledView } from "@/components/StyledComponents";
import axios from "axios";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useEffect, useState } from "react";
import { Alert, Animated, Button, Image, Linking, Platform, StyleSheet, Text, View } from "react-native";

async function uriToBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch the file");
  }
  const blob = await response.blob();
  return blob;
}

function blobToFile(blob: Blob, fileName: string): File {
  const file = new File([blob], fileName, { type: blob.type });
  return file;
}

async function uriToFile(url: string, fileName: string): Promise<File> {
  const blob = await uriToBlob(url);
  const file = blobToFile(blob, fileName);
  return file;
}

export default function PhotoPage() {
  const [files, setFiles] = useState<{ uri: string; file: File }[]>([]);
  const [message, setMessage] = useState<string>("");

  useEffect(() => {
    console.log("Files:", JSON.stringify(files));
  }, [files]);

  async function handleImagePickerResult(
    result: ImagePicker.ImagePickerResult,
  ): Promise<{ uri: string; file: File }[] | undefined> {
    if (!result.canceled) {
      const fileArray = await Promise.all(
        result.assets.map(async (asset) => {
          const file = await uriToFile(asset.uri, asset.fileName || `image_${new Date().getTime()}.jpg`);

          // Überprüfe die Dateigröße und warne, wenn sie 0 ist
          if (file.size === 0) {
            Alert.alert("Error", "Selected file is empty. Please try selecting another file.");
            return null; // Rückgabe von null, um zu signalisieren, dass die Datei ungültig ist
          }

          return { uri: asset.uri, file };
        }),
      );
      // Filtere ungültige Dateien heraus
      return fileArray.filter((item): item is { uri: string; file: File } => item !== null);
    }
  }

  async function pickImage() {
    const mediaLibraryPermission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!mediaLibraryPermission.granted) {
      Alert.alert("Permission Denied", "Permission to access media library is required.");
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 1,
    });

    const fileArray = await handleImagePickerResult(result);
    if (fileArray) setFiles(fileArray);
  }

  async function takeImage() {
    const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
    if (!cameraPermission.granted) {
      Alert.alert("Permission Denied", "Permission to access the camera is required.");
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 1,
    });

    const fileArray = await handleImagePickerResult(result);
    if (fileArray) setFiles(fileArray);
  }

  async function pickDocument(accept: string | string[] | undefined = "application/pdf") {
    const result = await DocumentPicker.getDocumentAsync({
      type: accept,
      multiple: true,
    });

    if (!result.canceled) {
      const fileArray = await Promise.all(
        result.assets.map(async (asset) => {
          const file = await uriToFile(asset.uri, asset.name || `document_${new Date().getTime()}.jpg`);
          return { uri: asset.uri, file };
        }),
      );

      setFiles(fileArray);
    }
  }

  async function handleUpload() {
    const formData = new FormData();

    // To understand why we treat files differently on web, see: https://dev.to/naderalfakesh/uploading-files-in-react-native-470m
    files.forEach((item) => {
      if (Platform.OS === "web") {
        formData.append("files", item.file);
      } else {
        formData.append("files", {
          name: item.file.name,
          type: item.file.type,
          uri: Platform.OS === "ios" ? item.uri.replace("file://", "") : item.uri,
        });
      }
    });

    try {
      const response = await axios.post("/Document", formData, {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      });
      console.log("Upload successful:", JSON.stringify(response.data));
      setMessage("Upload successful: " + JSON.stringify(response.data));
    } catch (error) {
      if (error instanceof Error) {
        setMessage("Upload failed: " + error.message);
      } else {
        setMessage("Upload failed: Unknown error");
      }
      console.error("Upload failed:", JSON.stringify(error));
    }
  }

  return (
    <Animated.ScrollView scrollEventThrottle={16}>
      <View style={styles.container}>
        {Platform.OS === "web" ? (
          <Button title="Pick a document" onPress={async () => await pickDocument(["image/*", "application/pdf"])} />
        ) : (
          <>
            <Button title="Pick an image from camera roll" onPress={pickImage} />
            <Button title="Pick a PDF document" onPress={async () => await pickDocument()} />
            <Button title="Take a Photo" onPress={takeImage} />
          </>
        )}
        {files.map((item, index) => (
          <StyledView key={index} style={{ marginTop: 10 }}>
            {item.file.type.startsWith("image/") ? (
              <Image source={{ uri: item.uri }} style={styles.image} />
            ) : item.file.type === "application/pdf" ? (
              <Text style={styles.pdfLink} onPress={() => Linking.openURL(item.uri)}>
                View PDF: {item.file.name || `Document ${index + 1}`}
              </Text>
            ) : (
              <Text>Invalid Input: {item.file.name || `Document ${index + 1}`}</Text>
            )}
          </StyledView>
        ))}
        <Button title="Upload" onPress={handleUpload} />
        {message ? <Text className="w-full text-center dark:text-white">{message}</Text> : null}
      </View>
    </Animated.ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
    margin: 20,
    paddingVertical: 32,
  },
  image: {
    width: 200,
    height: 200,
  },
  pdfLink: {
    color: "blue",
    textDecorationLine: "underline",
  },
});
