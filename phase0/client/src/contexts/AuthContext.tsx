import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";

export interface AuthUser {
  id: number;
  email: string;
  username: string;
  role: "user" | "admin";
  nameChosen: boolean;
  hasPassword: boolean;
  /** This session was just opened by an emailed code or link: a new password needs no current one. */
  canResetPassword: boolean;
  updatesOptIn: boolean;
  onboarded: boolean;
  /** False for an account from before the 18+ terms: nothing works until it accepts them. */
  termsAccepted: boolean;
  createdAt: string;
}

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  /** True until a session check has answered. A check that failed has not answered, so nobody is treated as signed out by an outage. */
  isLoading: boolean;
  /** The session check is failing (server asleep or down). It is tried again every 10 seconds. */
  unreachable: boolean;
  /**
   * The first answer is taking long, and nothing has failed. That is what a sleeping server looks
   * like: the host holds the request for half a minute or more while it wakes the server up.
   */
  waking: boolean;
  retrySession: () => void;
  /**
   * Call after a successful sign-in; the session cookie is already set.
   * `viaEmail` marks a sign-in by emailed code or link, which is also the
   * forgot-password path, so the player is offered a new password.
   */
  login: (user: AuthUser, options?: { viaEmail?: boolean }) => void;
  logout: () => Promise<void>;
  /** True right after an emailed sign-in to an account that already has a password. */
  resetOffer: boolean;
  dismissResetOffer: () => void;
  /** The Lab sets this while a spell is forging or on show, so the welcome dialog (v7.8) waits until the player moves on. */
  holdWelcome: boolean;
  setHoldWelcome: (hold: boolean) => void;
  /** Set when a share opened the welcome dialog (v7.10): the share to offer once it is complete. */
  welcomeShare: (() => void) | null;
  requestWelcome: (share: (() => void) | null) => void;
}

const WAKING_AFTER_MS = 4_000;

const AuthContext = createContext<AuthContextValue | null>(null);

// The session lives in an httpOnly cookie; the client never sees a token.
export function AuthProvider({ children }: { children: React.ReactNode }) {
  const utils = trpc.useUtils();
  const me = trpc.auth.me.useQuery(undefined, {
    staleTime: 5 * 60_000,
    retry: 2,
    refetchInterval: (query) => (query.state.status === "error" ? 10_000 : false),
  });
  const isLoading = me.data === undefined;
  const unreachable = isLoading && me.failureCount > 1;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    setSlow(false);
    if (!isLoading) return;
    const timer = setTimeout(() => setSlow(true), WAKING_AFTER_MS);
    return () => clearTimeout(timer);
  }, [isLoading]);
  const waking = isLoading && slow && !unreachable;
  const { refetch } = me;
  const retrySession = useCallback(() => void refetch(), [refetch]);
  const logoutMutation = trpc.auth.logout.useMutation();
  const [resetOffer, setResetOffer] = useState(false);
  const [holdWelcome, setHoldWelcome] = useState(false);
  const [welcomeShare, setWelcomeShare] = useState<(() => void) | null>(null);
  const requestWelcome = useCallback((share: (() => void) | null) => setWelcomeShare(() => share), []);

  const login = useCallback(
    (user: AuthUser, options?: { viaEmail?: boolean }) => {
      utils.auth.me.setData(undefined, user);
      if (options?.viaEmail && user.hasPassword && user.canResetPassword) setResetOffer(true);
    },
    [utils]
  );

  const dismissResetOffer = useCallback(() => setResetOffer(false), []);

  const logout = useCallback(async () => {
    await logoutMutation.mutateAsync().catch(() => {});
    setResetOffer(false);
    setWelcomeShare(null);
    utils.auth.me.setData(undefined, null);
    await utils.invalidate();
  }, [logoutMutation, utils]);

  const user = (me.data ?? null) as AuthUser | null;
  const value = useMemo(
    () => ({ user, isAuthenticated: user !== null, isLoading, unreachable, waking, retrySession, login, logout, resetOffer, dismissResetOffer, holdWelcome, setHoldWelcome, welcomeShare, requestWelcome }),
    [user, isLoading, unreachable, waking, retrySession, login, logout, resetOffer, dismissResetOffer, holdWelcome, welcomeShare, requestWelcome]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
