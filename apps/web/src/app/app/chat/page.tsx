import type { Metadata } from "next";
import { PublicConnect } from "@/components/landing/public-connect";
import { mcpUrl } from "@/lib/api";

export const metadata: Metadata = { title: "Chat verbinden" };

export default function ChatPage() {
  return <PublicConnect mcpUrl={mcpUrl} inApp />;
}
