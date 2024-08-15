import Snackbar from "@/components/Snackbar";
import { StyledText, StyledTextInput, StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";
import { useRouter } from "expo-router";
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
  const [loading, setLoading] = useState(false);

  const { authState, onRegister, onLogin } = useAuth();
  const router = useRouter();

  async function handleRegister() {
    setLoading(true);
    const res = await onRegister!(email, password);
    setMessage(res.message);
    setServerity(res.status === 200 || res.status === 201 ? "success" : "error");

    if (res.status === 200 || res.status === 201) {
      const timeout = setTimeout(async () => {
        const login = await onLogin!(email, password);
        if (login.status === 200) {
          router.replace("/");
        } else {
          setMessage(login.message);
          setServerity("error");
        }
      }, 2000);

      setLoading(false);
      return () => clearTimeout(timeout);
    }
    setLoading(false);
  }

  useEffect(() => {
    if (authState?.authenticated) {
      router.replace("/");
    }
  }, [authState]);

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

      <StyledView className={`w-full rounded-lg bg-blue-500 hover:opacity-90 ${loading && "opacity-75"}`}>
        <Pressable onPress={handleRegister} disabled={loading}>
          <StyledText className="w-full p-4 text-center font-bold">Register</StyledText>
        </Pressable>
      </StyledView>

      <StyledView className="mt-4">
        <Pressable onPress={() => router.push("/login")}>
          <StyledText className="text-blue-500 underline">Back to Login</StyledText>
        </Pressable>
      </StyledView>

      <Snackbar open={message !== ""} message={message} severity={severity} onClose={() => setMessage("")} />
    </StyledView>
  );
}
