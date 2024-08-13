import { StyledButton, StyledTextInput, StyledView } from "@/components/StyledComponents";
import React, { useState } from "react";
import { Text } from "react-native";

export default function App() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleLogin = () => {
    // Hier kommt die Login-Logik hin
    console.log("Login erfolgreich!");
  };

  return (
    <StyledView>
      <Text className="mb-8 text-center text-3xl font-bold">Login</Text>

      <StyledTextInput
        className="mb-4 rounded-lg border p-4"
        placeholder="Email"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
      />

      <StyledTextInput
        className="mb-4 rounded-lg border p-4"
        placeholder="Password"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
      />

      <StyledButton title="Login" onPress={handleLogin} className="rounded-lg bg-blue-500 p-4" />
    </StyledView>
  );
}
