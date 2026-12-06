"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type ReactNode } from "react";
import type { StepId } from "@/lib/pathway";
import type { ModelProfile } from "./types";

export type ChatMessage = {
  id: string;
  role: "assistant" | "user";
  content: string;
  /** Small chips rendered under a user message (e.g. "resume.pdf · attached"). */
  attachments?: string[];
};

type State = {
  profile: ModelProfile;
  completed: StepId[];
  chat: ChatMessage[];
  /** True when the profile came from the fictional demo persona. */
  demo: boolean;
};

type Action =
  | { type: "hydrate"; state: State }
  | { type: "patch"; patch: Partial<ModelProfile> }
  | { type: "replace"; profile: ModelProfile; demo: boolean }
  | { type: "chat"; messages: ChatMessage[] }
  | { type: "complete"; step: StepId }
  | { type: "reset" };

const STORAGE_KEY = "firstdollar:v1";
const EMPTY: State = { profile: { schema_version: 2 }, completed: [], chat: [], demo: false };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case "hydrate":
      return action.state;
    case "patch":
      return { ...state, profile: { ...state.profile, ...action.patch } };
    case "replace":
      return { ...state, profile: action.profile, demo: action.demo };
    case "chat":
      return { ...state, chat: action.messages };
    case "complete":
      return state.completed.includes(action.step)
        ? state
        : { ...state, completed: [...state.completed, action.step] };
    case "reset":
      return EMPTY;
  }
}

type Store = State & {
  ready: boolean;
  patchProfile: (patch: Partial<ModelProfile>) => void;
  replaceProfile: (profile: ModelProfile, demo: boolean) => void;
  setChat: (messages: ChatMessage[]) => void;
  completeStep: (step: StepId) => void;
  reset: () => void;
};

const StoreContext = createContext<Store | null>(null);

/**
 * Client-side store for one creator's journey, persisted to localStorage.
 * MVP only: swaps for Supabase once storage is set up.
 */
export function ProfileProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, EMPTY);
  const [ready, setReady] = useReducer(() => true, false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) dispatch({ type: "hydrate", state: { ...EMPTY, ...JSON.parse(raw) } });
    } catch {
      localStorage.removeItem(STORAGE_KEY);
    }
    setReady();
  }, []);

  useEffect(() => {
    if (ready) localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }, [state, ready]);

  // Another tab changed the journey (the live /crowd page reruns the model): follow it,
  // so this tab neither shows old numbers nor writes them back over the new ones.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY || !e.newValue) return;
      try {
        dispatch({ type: "hydrate", state: { ...EMPTY, ...JSON.parse(e.newValue) } });
      } catch {
        /* ignore a half-written value */
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const patchProfile = useCallback((patch: Partial<ModelProfile>) => dispatch({ type: "patch", patch }), []);
  const replaceProfile = useCallback(
    (profile: ModelProfile, demo: boolean) => dispatch({ type: "replace", profile, demo }),
    [],
  );
  const setChat = useCallback((messages: ChatMessage[]) => dispatch({ type: "chat", messages }), []);
  const completeStep = useCallback((step: StepId) => dispatch({ type: "complete", step }), []);
  const reset = useCallback(() => dispatch({ type: "reset" }), []);

  const value = useMemo(
    () => ({ ...state, ready, patchProfile, replaceProfile, setChat, completeStep, reset }),
    [state, ready, patchProfile, replaceProfile, setChat, completeStep, reset],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useProfile() {
  const store = useContext(StoreContext);
  if (!store) throw new Error("useProfile must be used inside <ProfileProvider>");
  return store;
}
