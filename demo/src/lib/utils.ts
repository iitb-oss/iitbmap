import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, props: Record<string, unknown> = {}): HTMLElementTagNameMap[K] {
  return parent.appendChild(Object.assign(document.createElement(tag), props));
}

export function downloadBlob(blob: Blob, file: string): void {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function toErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
