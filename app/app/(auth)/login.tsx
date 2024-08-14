import Snackbar from "@/components/Snackbar";
import { StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import axiosInstance from "@/services/axios";
import axios from "axios";
import { useState } from "react";
import { Alert, Pressable } from "react-native";

const styles = {
  textInput: "mb-4 rounded-lg border p-4 dark:text-white dark:border-white",
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin() {
    setLoading(true);
    try {
      const res = await axiosInstance.post("/login", { email, password });
      console.log(res);
      setMessage("Login successful!");
    } catch (error) {
      if (error instanceof Error) {
        if (axios.isAxiosError(error)) {
          if (error.response?.status === 401) {
            setMessage("Invalid credentials");
            Alert.alert("Invalid credentials");
            return;
          }
        }
        setMessage(error.message);
      } else {
        console.error(error);
        setMessage("Unknown error!");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <StyledView className="rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
      <StyledText className="mb-8 text-center text-3xl font-bold underline dark:text-white">Login</StyledText>

      <StyledTextInput
        className={styles.textInput}
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        inputMode="email"
      />

      <StyledTextInput
        className={styles.textInput}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <StyledView className={`w-full rounded-lg bg-blue-500 hover:opacity-90 ${loading && "opacity-80"}`}>
        <Pressable onPress={handleLogin} disabled={loading}>
          <StyledText className="w-full p-4 text-center font-bold">Login</StyledText>
        </Pressable>
      </StyledView>

      <Snackbar open={message !== ""} message={message} severity={"error"} onClose={() => setMessage("")} />
    </StyledView>
  );
}
