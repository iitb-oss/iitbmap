import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function el<K extends keyof HTMLElementTagNameMap>(parent: HTMLElement, tag: K, props: Record<string, unknown> = {}): HTMLElementTagNameMap[K] {
  return parent.appendChild(Object.assign(document.createElement(tag), props));
}
