import AuthForm, { FormInputs } from "@/components/forms/AuthForm";
import Snackbar from "@/components/Snackbar";
import { StyledText, StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";
import { useRouter } from "expo-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Pressable } from "react-native";

export default function RegisterPage() {
  const [message, setMessage] = useState("");
  const [severity, setServerity] = useState<"success" | "error">("success");

  const { onRegister, onLogin } = useAuth();
  const router = useRouter();
  const form = useForm({
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function handleRegister(data: FormInputs) {
    const { email, password } = data;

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

      return () => clearTimeout(timeout);
    }
  }

  return (
    <StyledView className="space-y-6">
      <StyledText className="mb-2 text-center text-3xl font-bold underline dark:text-white">Register</StyledText>

      <AuthForm form={form} onSubmit={handleRegister} submitButtonText="Register" />

      <StyledView className="mt-4">
        <Pressable onPress={() => router.push("/login")}>
          <StyledText className="text-blue-500 underline">Back to Login</StyledText>
        </Pressable>
      </StyledView>

      <Snackbar open={message !== ""} message={message} severity={severity} onClose={() => setMessage("")} />
    </StyledView>
  );
}
