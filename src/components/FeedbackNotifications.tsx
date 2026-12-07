"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

type FeedbackType = "success" | "error";

type Toast = {
  id: number;
  type: FeedbackType;
  message: string;
};

type ToastContextValue = {
  addToast: (type: FeedbackType, message: string) => number;
  removeToast: (id: number) => void;
};

const ToastContext = createContext<ToastContextValue | null>(null);
const DISMISS_DELAY_MS = 5000;

export function FeedbackNotificationsProvider({
  children,
}: {
  children: ReactNode;
}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const addToast = useCallback((type: FeedbackType, message: string) => {
    const id = ++nextId.current;
    setToasts((current) => [...current, { id, type, message }].slice(-5));
    return id;
  }, []);

  const removeToast = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const contextValue = useMemo(
    () => ({ addToast, removeToast }),
    [addToast, removeToast]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div className="fixed right-4 top-4 z-[100] flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            role={toast.type === "error" ? "alert" : "status"}
            aria-live={toast.type === "error" ? "assertive" : "polite"}
            aria-atomic="true"
            className={`break-words rounded-xl border px-4 py-3 text-sm shadow-lg ${
              toast.type === "error"
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            {toast.message}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function FeedbackNotification({
  type,
  message,
  onDismiss,
}: {
  type: FeedbackType;
  message: string;
  onDismiss: () => void;
}) {
  const context = useContext(ToastContext);
  const onDismissRef = useRef(onDismiss);

  useEffect(() => {
    onDismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    if (!message) return;
    if (!context) {
      throw new Error(
        "FeedbackNotification must be used within FeedbackNotificationsProvider."
      );
    }

    const id = context.addToast(type, message);
    const timeoutId = window.setTimeout(() => {
      context.removeToast(id);
      onDismissRef.current();
    }, DISMISS_DELAY_MS);

    return () => {
      window.clearTimeout(timeoutId);
      context.removeToast(id);
    };
  }, [context, message, type]);

  return null;
}
