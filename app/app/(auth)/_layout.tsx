import { StyledView } from "@/components/StyledComponents";
import { Slot } from "expo-router";
import { Dimensions, Keyboard, KeyboardAvoidingView, Platform, TouchableWithoutFeedback } from "react-native";

export default function AuthLayout() {
  return (
    <KeyboardDismiss>
      <StyledView className="flex h-full items-center justify-center">
        <KeyboardAvoiding>
          <StyledView className="w-full max-w-xl p-5">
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

  const windowWidth = Dimensions.get("window").width;

  // Maybe not good to use position for android and ios (https://reactnative.dev/docs/keyboardavoidingview#behavior)
  return (
    <KeyboardAvoidingView behavior={"position"} contentContainerStyle={{ minWidth: Math.min(windowWidth, 400) }}>
      {children}
    </KeyboardAvoidingView>
  );
}
