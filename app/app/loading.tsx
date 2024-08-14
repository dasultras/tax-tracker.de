import { StyledView } from "@/components/StyledComponents";

export default function LoadingPage() {
  return (
    <StyledView className="flex h-screen items-center justify-center">
      <StyledView className="h-20 w-20 animate-spin rounded-full border-4 border-t-4 border-gray-200 border-t-black"></StyledView>
    </StyledView>
  );
}
