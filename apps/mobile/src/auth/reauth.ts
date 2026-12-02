import { create } from 'zustand';

/**
 * SEC-13: the sheet that asks for the password (and authenticator code) again. The API client
 * calls `ask()` on reauth_required and waits; the sheet resolves it.
 */
interface ReauthState {
  open: boolean;
  resolve: ((ok: boolean) => void) | null;
  ask(): Promise<boolean>;
  finish(ok: boolean): void;
}

export const useReauth = create<ReauthState>((set, get) => ({
  open: false,
  resolve: null,
  ask: () => {
    // Several requests at once share one prompt.
    const pending = get().resolve;
    return new Promise<boolean>((resolve) => {
      set({
        open: true,
        resolve: (ok) => {
          pending?.(ok);
          resolve(ok);
        },
      });
    });
  },
  finish: (ok) => {
    get().resolve?.(ok);
    set({ open: false, resolve: null });
  },
}));
