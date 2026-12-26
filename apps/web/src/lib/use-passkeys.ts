"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

export function usePasskeys(rpId: string | null) {
  return useSyncExternalStore(
    subscribe,
    () =>
      rpId !== null &&
      window.isSecureContext &&
      (location.hostname === rpId || location.hostname.endsWith(`.${rpId}`)) &&
      typeof window.PublicKeyCredential?.parseCreationOptionsFromJSON === "function" &&
      typeof PublicKeyCredential.parseRequestOptionsFromJSON === "function" &&
      typeof PublicKeyCredential.prototype.toJSON === "function" &&
      typeof navigator.credentials?.create === "function" &&
      typeof navigator.credentials.get === "function",
    () => null,
  );
}
