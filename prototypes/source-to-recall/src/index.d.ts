export interface Palette {
  background: string; surface: string; tray: string; line: string;
  evidence: string; ink: string; accent: string; shadow: string;
}
export interface Options {
  /** Overrides on top of `repoCurrent`. */
  palette?: Partial<Palette>;
  /** 'auto' switches to 'tall' when the container is narrower than it is high. */
  layout?: 'auto' | 'wide' | 'tall';
  /** Let the host's own background show through. Default false. */
  transparent?: boolean;
  autoplay?: boolean;
  /** 'auto' follows prefers-reduced-motion, live. */
  reducedMotion?: 'auto' | boolean;
  maxPixelRatio?: number;
  /** Accessible description. Without it the canvas is hidden from assistive tech. */
  label?: string;
}
export interface SourceToRecall {
  readonly canvas: HTMLCanvasElement;
  readonly duration: number;
  readonly time: number;
  readonly playing: boolean;
  play(): void;
  pause(): void;
  seek(seconds: number): void;
  resize(): void;
  dispose(): void;
}
/** Throws if WebGL is unavailable. */
export function createSourceToRecall(container: HTMLElement, options?: Options): SourceToRecall;
export const DURATION: number;
export const STILL_TIME: number;
export const figmaLight: Palette;
export const repoCurrent: Palette;
