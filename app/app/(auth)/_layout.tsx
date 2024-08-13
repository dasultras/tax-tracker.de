import { Slot } from "expo-router";
import { styled } from "nativewind";
import { View } from "react-native";

const StyledView = styled(View);

export default function AuthLayout() {
  return (
    <StyledView className="flex h-full items-center justify-center">
      <StyledView className="w-full max-w-xl p-10">
        <Slot />
      </StyledView>
    </StyledView>
  );
}
