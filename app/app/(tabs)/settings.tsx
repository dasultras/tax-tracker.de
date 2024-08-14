import { StyledText, StyledView } from "@/components/StyledComponents";
import { useAuth } from "@/context/AuthProvider";

export default function SettingsPage() {
  const { authState, onLogout } = useAuth();

  return (
    <StyledView className="flex h-screen items-center justify-center">
      <StyledText className="text-2xl dark:text-white">Settings</StyledText>

      {authState?.authenticated && (
        <StyledView className="mt-4">
          <StyledText className="text-blue-500 underline" onPress={onLogout}>
            Logout
          </StyledText>
        </StyledView>
      )}
    </StyledView>
  );
}
