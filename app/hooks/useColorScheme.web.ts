import { useState, useEffect } from "react";
import { ColorSchemeName } from "react-native";

function getColorScheme(): ColorSchemeName {
  return typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";
}

export function useColorScheme() {
  // Für Web-Umgebung
  const [colorScheme, setColorScheme] = useState<ColorSchemeName>(
    getColorScheme()
  );

  useEffect(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
      const handleChange = () => {
        setColorScheme(mediaQuery.matches ? "dark" : "light");
      };

      mediaQuery.addListener(handleChange);
      return () => mediaQuery.removeListener(handleChange);
    }
  }, []);

  return colorScheme;
}
