import { StyledComponent } from "nativewind";
import React, { useEffect } from "react";
import { Animated, Easing, Pressable } from "react-native";
import { StyledText } from "./StyledComponents";

interface SlideSnackbarProps {
  message: string;
  open?: boolean;
  severity?: "success" | "error" | "warning" | "info";
  onClose?: () => void;
  autoHideDuration?: number;
}

export default function SlideSnackbar({
  message,
  open = true,
  severity = "info",
  onClose: onClose,
  autoHideDuration,
}: SlideSnackbarProps) {
  const slideAnim = React.useRef(new Animated.Value(100)).current; // Initial position off-screen

  useEffect(() => {
    if (open) {
      // Slide in animation
      Animated.timing(slideAnim, {
        toValue: 0,
        duration: 300,
        easing: Easing.out(Easing.ease),
        useNativeDriver: true,
      }).start();

      if (!!autoHideDuration) {
        console.log("Auto hide duration", autoHideDuration);
        const timer = setTimeout(() => {
          handleClose();
        }, autoHideDuration);

        return () => clearTimeout(timer);
      }
    } else {
      // Slide out animation
      Animated.timing(slideAnim, {
        toValue: 100,
        duration: 300,
        easing: Easing.in(Easing.ease),
        useNativeDriver: true,
      }).start();
    }
  }, [open, autoHideDuration]);

  if (!open) {
    return null;
  }

  function handleClose() {
    if (onClose) {
      onClose();
    }
    open = false;
  }

  const styles = {
    success: "bg-green-500",
    error: "bg-red-500",
    warning: "bg-orange-600",
    info: "bg-white dark:bg-black",
  };

  function getSeverityStyle(severity: string) {
    switch (severity) {
      case "success":
        return styles.success;
      case "error":
        return styles.error;
      case "warning":
        return styles.warning;
      case "info":
      default:
        return styles.info;
    }
  }

  return (
    <StyledComponent
      component={Animated.View}
      className={`bottom-4 right-4 top-4 z-50 rounded-lg ${getSeverityStyle(severity)}`}
      style={{ transform: [{ translateX: slideAnim }] }}
    >
      <Pressable onPress={handleClose}>
        <StyledText className="text-black dark:text-white">{message}</StyledText>
      </Pressable>
    </StyledComponent>
  );
}
