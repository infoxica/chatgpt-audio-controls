export function createWordPlayer(
  read: () => {
    session: number;
    root: HTMLElement | null;
    media: HTMLMediaElement | null;
    time: number;
    stop: boolean;
    ended: boolean;
    paused: boolean;
    blob: () => Promise<Blob>;
  },
  status: (message: string) => void,
  refresh: () => void,
): { update(): boolean; cancel(): void };
