import { StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";
import { Redirect, Slot } from "expo-router";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, TouchableWithoutFeedback } from "react-native";

export default function AuthLayout() {
  const { authState } = useAuth();

  if (authState?.authenticated) {
    return <Redirect href="/" />;
  }

  return (
    <KeyboardDismiss>
      <StyledView className="flex h-full items-center justify-center">
        <KeyboardAvoiding>
          <StyledView className="w-full max-w-xl rounded-xl bg-white p-10 shadow-xl dark:bg-neutral-900">
            <Slot />
          </StyledView>
        </KeyboardAvoiding>
      </StyledView>
    </KeyboardDismiss>
  );
}

function KeyboardDismiss({ children }: { children: React.ReactNode }) {
  if (Platform.OS === "web") return children;

  return <TouchableWithoutFeedback onPress={Keyboard.dismiss}>{children}</TouchableWithoutFeedback>;
}

function KeyboardAvoiding({ children }: { children: React.ReactNode }) {
  if (Platform.OS === "web") return children;

  if (Platform.OS === "ios") {
    const windowHeight = Dimensions.get("window").height;
    return (
      <StyledView style={{ marginBottom: (windowHeight - 500) / 2, width: "100%", paddingHorizontal: 24 }}>
        {children}
      </StyledView>
    );
  }

  const windowWidth = Dimensions.get("window").width;
  // Maybe not good to use position for android and ios (https://reactnative.dev/docs/keyboardavoidingview#behavior)
  return (
    <KeyboardAvoidingView behavior={"position"} contentContainerStyle={{ minWidth: Math.min(windowWidth, 400) }}>
      {children}
    </KeyboardAvoidingView>
  );
}
