import axiosInstance from "@/services/axios";
import axios from "axios";
import { createContext, ReactNode, useContext, useEffect, useState } from "react";

interface SuccessfulLoginResponse {
  tokenType: string;
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
}

export interface AuthStateType extends Partial<SuccessfulLoginResponse> {
  authenticated: boolean;
}

interface AuthContextType {
  authState?: AuthStateType;
  onRegister?: (email: string, password: string) => Promise<AuthResponse>;
  onLogin?: (email: string, password: string) => Promise<AuthResponse>;
  onLogout?: () => Promise<void>;
}

export interface AuthResponse {
  status: number;
  message: string;
}

const AuthContext = createContext<AuthContextType>({});

export const useAuth = () => useContext(AuthContext);

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [authState, setAuthState] = useState<AuthStateType>({ authenticated: false });

  useEffect(() => {
    if (authState.authenticated && authState.accessToken && authState.tokenType) {
      console.debug("Setting Authorization header");
      axios.defaults.headers.common["Authorization"] = `${authState.tokenType} ${authState?.accessToken}`;
    } else if (axios.defaults.headers.common["Authorization"]) {
      console.debug("Removing Authorization header");
      delete axios.defaults.headers.common["Authorization"];
    }
  }, [authState]);

  async function onRegister(email: string, password: string): Promise<AuthResponse> {
    try {
      const res = await axiosInstance.post("/register", { email, password });
      return { message: "Registration successful!", status: res.status };
    } catch (error) {
      if (error instanceof Error) {
        if (axios.isAxiosError(error)) {
          if (error.response?.status === 400) {
            return { message: "Fehlerhafte Eingabe: " + JSON.stringify(error.response.data?.errors), status: 400 };
          }
        }
      }
      console.error("Unknown Error: ", error);
      const errorMessage = error instanceof Error && error.message ? ": " + error.message : ".";
      return { message: "Unknown error" + errorMessage, status: 500 };
    }
  }

  async function onLogin(email: string, password: string): Promise<AuthResponse> {
    try {
      const res = await axiosInstance.post("/login", { email, password });
      const data = res.data as SuccessfulLoginResponse;
      setAuthState({ authenticated: true, ...data });
      console.log("Login successful!");
      return { message: "Login successful!", status: 200 };
    } catch (error) {
      if (error instanceof Error) {
        if (axios.isAxiosError(error)) {
          if (error.response?.status === 401) {
            return { message: "Invalid credentials", status: 401 };
          }
          return { message: error.message, status: error.response?.status || 500 };
        }
      }
      return { message: "Unknown error", status: 500 };
    }
  }

  async function onLogout(): Promise<void> {
    // Remove HTTP Authorization header
    delete axios.defaults.headers.common["Authorization"];

    // Clear AuthState
    setAuthState({ authenticated: false });
  }

  return <AuthContext.Provider value={{ authState, onRegister, onLogin, onLogout }}>{children}</AuthContext.Provider>;
}
