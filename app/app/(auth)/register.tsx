import { StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";
import { useEffect, useState } from "react";
import { Pressable } from "react-native";

const styles = {
  textInput: "mb-4 rounded-lg border p-4 dark:text-white dark:border-white",
};

export default function RegisterPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [severity, setServerity] = useState<"success" | "error">("success");

  const { onRegister } = useAuth();

  async function handleRegister() {
    const res = await onRegister!(email, password);
    setMessage(res.message);
    setServerity(res.status === 200 ? "success" : "error");
  }

  useEffect(() => {
    const interval = setInterval(() => setMessage(""), 5000);
    return () => clearInterval(interval);
  }, [message]);

  return (
    <StyledView className="rounded-xl bg-white p-5 shadow-xl dark:bg-neutral-900">
      <StyledText className="mb-8 text-center text-3xl font-bold underline dark:text-white">Register</StyledText>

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

      <StyledView className="w-full rounded-lg bg-blue-500">
        <Pressable onPress={handleRegister}>
          <StyledText className="w-full p-4 text-center font-bold">Register</StyledText>
        </Pressable>
      </StyledView>

      {message && (
        <StyledText
          className={`mt-4 ${severity === "success" ? "text-green-600" : severity === "error" && "text-red-600"}`}
        >
          {message}
        </StyledText>
      )}
    </StyledView>
  );
}
