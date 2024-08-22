import { StyledView } from "@/components/StyledComponents";
import axios from "axios";
import * as DocumentPicker from "expo-document-picker";
import * as ImagePicker from "expo-image-picker";
import { useState } from "react";
import { Button, Image, Linking, Platform, StyleSheet, Text, View } from "react-native";

async function uriToBlob(url: string): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) {
    throw new Error("Failed to fetch the image");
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

async function uploadFiles(files: File[]) {
  const formData = new FormData();

  // Dateien zum FormData-Objekt hinzufügen
  files.forEach((file) => {
    formData.append("files", file);
  });

  try {
    const response = await axios.post("/media", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    console.log("Upload successful:", JSON.stringify(response.data));
  } catch (error) {
    console.error("Upload failed:", JSON.stringify(error));
  }
}

export default function PhotoPage() {
  const [files, setFiles] = useState<File[]>([]);

  async function handleImagePickerResult(result: ImagePicker.ImagePickerResult): Promise<File[] | undefined> {
    if (!result.canceled) {
      return await Promise.all(
        result.assets.map(async (asset) => {
          return await uriToFile(asset.uri, asset.fileName || `image_${new Date().getTime()}.jpg`);
        }),
      );
    }
  }

  async function pickImage() {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 1,
    });

    const fileArray = await handleImagePickerResult(result);
    if (fileArray) setFiles(fileArray);
  }

  async function takeImage() {
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      quality: 1,
    });

    const fileArray = await handleImagePickerResult(result);
    if (fileArray) setFiles(fileArray);
  }

  async function pickDocument() {
    const result = await DocumentPicker.getDocumentAsync({
      type: "application/pdf",
      multiple: true,
    });

    if (!result.canceled) {
      const fileArray = await Promise.all(
        result.assets.map(async (asset) => {
          return await uriToFile(asset.uri, asset.name || `document_${new Date().getTime()}.jpg`);
        }),
      );

      setFiles(fileArray);
    }
  }

  function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const selectedFiles = event.target.files ? Array.from(event.target.files) : [];

    setFiles(selectedFiles);
  }

  async function handleUpload() {
    await uploadFiles(files);
  }

  if (Platform.OS === "web")
    return (
      <div>
        <input type="file" accept="image/*,application/pdf" multiple onChange={handleFileChange} />
        <div>
          {files.map((file, index) => (
            <div key={index} style={{ marginTop: "10px" }}>
              {file.type.startsWith("image/") ? (
                <img
                  src={URL.createObjectURL(file)}
                  alt={`preview ${index}`}
                  style={{ width: "200px", height: "auto" }}
                />
              ) : (
                <a href={URL.createObjectURL(file)} target="_blank" rel="noopener noreferrer">
                  {file.name}
                </a>
              )}
            </div>
          ))}
        </div>
        <div>
          <button onClick={handleUpload}>Upload</button>
        </div>
      </div>
    );

  return (
    <View style={styles.container}>
      <Button title="Pick an image from camera roll" onPress={pickImage} />
      <Button title="Pick a PDF document" onPress={pickDocument} />
      <Button title="Take a Photo" onPress={takeImage} />
      {files.map((file, index) => (
        <StyledView key={index} style={{ marginTop: 10 }}>
          {file.type.startsWith("image/") ? (
            <Image source={{ uri: URL.createObjectURL(file) }} style={styles.image} />
          ) : file.type === "application/pdf" ? (
            <Text style={styles.pdfLink} onPress={() => Linking.openURL(URL.createObjectURL(file))}>
              View PDF: {file.name || `Document ${index + 1}`}
            </Text>
          ) : (
            <Text>Invalid Input: {file.name || `Document ${index + 1}`}</Text>
          )}
        </StyledView>
      ))}
      <Button title="Upload" onPress={handleUpload} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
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
