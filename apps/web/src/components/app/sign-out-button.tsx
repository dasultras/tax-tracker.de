"use client";

import { LogOut } from "lucide-react";
import { useTransition } from "react";
import { Button } from "@/components/ui/button";

export function SignOutButton() {
  const [pending, startTransition] = useTransition();

  function signOut() {
    startTransition(async () => {
      const response = await fetch("/api/auth/sign-out", { method: "POST" }).catch(() => null);
      if (response?.ok) window.location.replace("/login");
    });
  }

  return (
    <Button
      variant="ghost"
      size="icon-lg"
      className="rounded-full"
      aria-label="Abmelden"
      title="Abmelden"
      disabled={pending}
      onClick={signOut}
    >
      <LogOut aria-hidden="true" />
    </Button>
  );
}
