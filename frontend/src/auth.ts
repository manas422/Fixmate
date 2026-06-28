import { createContext, useContext, useState, useEffect, ReactNode, useCallback } from "react";
import { apiFetch, tokenStore } from "./api";

export type User = {
  id: string;
  email: string;
  name: string;
  phone?: string;
  role: "customer" | "technician";
  category?: string;
  experience_years?: number;
  rating?: number;
  ratings_count?: number;
  is_online?: boolean;
  earnings?: number;
};

type AuthCtx = {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<User>;
  register: (payload: any) => Promise<User>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
};

import React from "react";

const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const bootstrap = useCallback(async () => {
    try {
      const token = await tokenStore.get();
      if (!token) {
        setUser(null);
        return;
      }
      const me = await apiFetch<User>("/auth/me");
      setUser(me);
    } catch {
      await tokenStore.clear();
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrap();
  }, [bootstrap]);

  const login = async (email: string, password: string) => {
    const data = await apiFetch<{ token: string; user: User }>("/auth/login", {
      method: "POST",
      body: { email, password },
      auth: false,
    });
    await tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload: any) => {
    const data = await apiFetch<{ token: string; user: User }>("/auth/register", {
      method: "POST",
      body: payload,
      auth: false,
    });
    await tokenStore.set(data.token);
    setUser(data.user);
    return data.user;
  };

  const logout = async () => {
    await tokenStore.clear();
    setUser(null);
  };

  const refresh = async () => {
    try {
      const me = await apiFetch<User>("/auth/me");
      setUser(me);
    } catch {
      // ignore
    }
  };

  return React.createElement(Ctx.Provider, { value: { user, loading, login, register, logout, refresh } }, children);
}

export function useAuth(): AuthCtx {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useAuth must be inside AuthProvider");
  return ctx;
}
