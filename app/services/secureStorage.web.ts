import Cookies from "js-cookie";

export async function setAsync(key: string, value: string): Promise<void> {
  Cookies.set(key, value, { secure: true, expires: 7 });
}

export async function getAsync(key: string): Promise<string | null> {
  const value = Cookies.get(key);
  return value !== undefined ? value : null;
}

export async function deleteAsync(key: string): Promise<void> {
  Cookies.remove(key);
}
