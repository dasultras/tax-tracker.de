import { deleteItemAsync, getItemAsync, setItemAsync } from "expo-secure-store";

export async function setAsync(key: string, value: string): Promise<void> {
  await setItemAsync(key, value);
}

export async function getAsync(key: string): Promise<string | null> {
  return await getItemAsync(key);
}

export async function deleteAsync(key: string): Promise<void> {
  return deleteItemAsync(key);
}
