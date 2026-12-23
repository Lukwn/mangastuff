export interface ImageSize {
  width: number;
  height: number;
}

export type PreloadStatus = 'ready' | 'error';

export interface PreloaderListener {
  onReady: (url: string, size: ImageSize, image: HTMLImageElement) => void;
  onError: (url: string) => void;
  /** The image left the wanted window and its decoded copy was dropped. */
  onRelease: (url: string) => void;
}

interface Entry {
  url: string;
  state: 'queued' | 'loading' | 'ready' | 'error';
  image: HTMLImageElement | undefined;
}

/**
 * Fetches and *decodes* a bounded, prioritised set of images ahead of display, so a
 * page is fully decoded before its <img> is mounted (no progressive paint, no flicker).
 *
 * Memory is bounded by the wanted set: anything outside it is cancelled or released,
 * which lets the browser free the decoded bitmap. Never feed it a whole chapter.
 */
export class ImagePreloader {
  private readonly entries = new Map<string, Entry>();
  private readonly concurrency: number;
  private readonly listener: PreloaderListener;
  private wanted: string[] = [];
  private active = 0;
  private disposed = false;

  constructor(concurrency: number, listener: PreloaderListener) {
    this.concurrency = concurrency;
    this.listener = listener;
  }

  /** Replaces the wanted set. Order = priority (first is loaded first). */
  setWanted(urls: readonly string[]): void {
    if (this.disposed) return;
    const wantedSet = new Set(urls);
    for (const entry of [...this.entries.values()]) {
      if (!wantedSet.has(entry.url)) this.release(entry);
    }
    this.wanted = [...wantedSet];
    for (const url of this.wanted) {
      if (!this.entries.has(url)) this.entries.set(url, { url, state: 'queued', image: undefined });
    }
    this.pump();
  }

  /** Re-queues a failed image if it is still wanted. */
  retry(url: string): void {
    const entry = this.entries.get(url);
    if (entry?.state !== 'error') return;
    entry.state = 'queued';
    this.pump();
  }

  /** Re-queues every failed image (they are all wanted) and returns their URLs. */
  retryFailed(): string[] {
    const failed = [...this.entries.values()].filter((entry) => entry.state === 'error');
    for (const entry of failed) entry.state = 'queued';
    this.pump();
    return failed.map((entry) => entry.url);
  }

  dispose(): void {
    this.disposed = true;
    for (const entry of [...this.entries.values()]) this.release(entry, false);
    this.wanted = [];
  }

  private pump(): void {
    for (const url of this.wanted) {
      if (this.active >= this.concurrency) return;
      const entry = this.entries.get(url);
      if (entry?.state === 'queued') this.start(entry);
    }
  }

  private start(entry: Entry): void {
    entry.state = 'loading';
    this.active++;
    const image = new Image();
    image.decoding = 'async';
    entry.image = image;
    image.src = entry.url;
    image
      .decode()
      .then(
        () => {
          if (this.entries.get(entry.url) !== entry) return; // released meanwhile
          entry.state = 'ready';
          this.listener.onReady(entry.url, { width: image.naturalWidth, height: image.naturalHeight }, image);
        },
        () => {
          if (this.entries.get(entry.url) !== entry) return;
          entry.state = 'error';
          entry.image = undefined;
          this.listener.onError(entry.url);
        },
      )
      .finally(() => {
        this.active--;
        this.pump();
      });
  }

  private release(entry: Entry, notify = true): void {
    const wasSettled = entry.state === 'ready' || entry.state === 'error';
    if (entry.image && entry.state === 'loading') {
      entry.image.src = ''; // cancels the request; decode() rejects and frees the slot
    }
    entry.image = undefined;
    this.entries.delete(entry.url);
    if (notify && wasSettled) this.listener.onRelease(entry.url);
  }
}
