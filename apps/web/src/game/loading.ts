import { create } from "zustand";

interface LoadingState {
  /** How much of each file has arrived, 0 to 1, by URL. */
  files: Record<string, number>;
  progress: (url: string, part: number) => void;
}

/** Download progress, for the lobby's preview and the loading screen. */
export const useLoading = create<LoadingState>((set) => ({
  files: {},
  progress: (url, part) => set((s) => ({ files: { ...s.files, [url]: part } })),
}));

/** Let the browser draw what is on screen now before a long stretch of work. A hidden tab draws nothing, so do not wait on it. */
export function painted(): Promise<void> {
  return new Promise((done) => {
    requestAnimationFrame(() => requestAnimationFrame(() => done()));
    setTimeout(done, 150);
  });
}
