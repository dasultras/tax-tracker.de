import AuthForm, { FormInputs } from "@/components/forms/AuthForm";
import Snackbar from "@/components/Snackbar";
import { StyledText, StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Pressable } from "react-native";

export default function LoginPage() {
  const [message, setMessage] = useState("");
  const [severity, setServerity] = useState<"success" | "error">("success");

  const { onLogin } = useAuth();
  const router = useRouter();
  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function handleLogin(data: FormInputs) {
    console.log("Form Data: ", JSON.stringify(data));

    const { email, password } = data;
    const res = await onLogin!(email, password);
    setMessage(res.message);
    setServerity(res.status === 200 ? "success" : "error");
  }

  return (
    <StyledView className="space-y-6">
      <StyledText className="mb-2 text-center text-3xl font-bold underline dark:text-white">Login</StyledText>

      <AuthForm form={form} onSubmit={handleLogin} submitButtonText="Login" />

      <StyledView className="mt-4">
        <Pressable onPress={() => router.push("/register")}>
          <StyledText className="text-blue-500 underline">Noch kein Account? Register dich hier!</StyledText>
        </Pressable>
      </StyledView>
      <Snackbar open={message !== ""} message={message} severity={severity} onClose={() => setMessage("")} />
    </StyledView>
  );
}
