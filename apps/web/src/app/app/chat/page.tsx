import type { Metadata } from "next";
import { ScreenHeader } from "@/components/app/screen";
import { PublicConnect } from "@/components/landing/public-connect";
import { mcpUrl } from "@/lib/api";

export const metadata: Metadata = { title: "Chat verbinden" };

export default function ChatPage() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <ScreenHeader
        title="Chat verbinden"
        subtitle="Verbinde Claude, ChatGPT oder einen anderen KI-Client über MCP mit dieser Instanz."
      />
      <PublicConnect mcpUrl={mcpUrl} headingLevel="h2" />
    </div>
  );
}
