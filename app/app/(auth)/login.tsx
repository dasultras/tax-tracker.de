import { StyledButton, StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import axiosInstance from "@/services/axios";
import axios from "axios";
import { useState } from "react";

const styles = {
  textInput: "mb-4 rounded-lg border p-4 dark:text-white dark:border-white",
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function handleLogin() {
    // Hier kommt die Login-Logik hin
    console.log("Login started!");
    try {
      const res = await axiosInstance.post("/login", { email, password });
      console.log(res.statusText);
    } catch (error) {
      if (error instanceof Error) {
        console.error(error.message + (axios.isAxiosError(error) && `: ${error.response?.data.message}`));
      } else {
        console.error(error);
      }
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
        keyboardType="email-address"
      />

      <StyledTextInput
        className={styles.textInput}
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <StyledView className="w-full rounded-lg bg-blue-500">
        <StyledButton title="Login" onPress={handleLogin} className="w-full p-4" />
      </StyledView>
    </StyledView>
  );
}
