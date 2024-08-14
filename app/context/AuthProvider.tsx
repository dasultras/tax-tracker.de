import LoadingPage from "@/app/loading";
import * as SecureStorage from "@/services/secureStorage";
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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadAuthState() {
      const authState = await SecureStorage.getAsync("authState");
      if (authState) {
        setAuthState(JSON.parse(authState));
        console.debug("Loaded auth state from storage");
      }
    }

    loadAuthState().finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (
      authState.authenticated &&
      authState.accessToken &&
      authState.tokenType &&
      axios.defaults.headers.common["Authorization"] !== `${authState.tokenType} ${authState?.accessToken}`
    ) {
      console.debug("Setting Authorization header");
      axios.defaults.headers.common["Authorization"] = `${authState.tokenType} ${authState?.accessToken}`;
    }
  }, [authState]);

  async function onRegister(email: string, password: string): Promise<AuthResponse> {
    try {
      const res = await axios.post("/register", { email, password });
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
      const res = await axios.post("/login", { email, password });
      const data = res.data as SuccessfulLoginResponse;
      const newAuthState = { authenticated: true, ...data };
      setAuthState(newAuthState);
      SecureStorage.setAsync("authState", JSON.stringify(newAuthState));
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

    // Clear AuthState from storage
    SecureStorage.deleteAsync("authState");
  }

  if (loading) return <LoadingPage />;

  return <AuthContext.Provider value={{ authState, onRegister, onLogin, onLogout }}>{children}</AuthContext.Provider>;
}
