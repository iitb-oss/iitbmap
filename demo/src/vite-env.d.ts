/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Base URL of the share Worker (worker/), e.g. "https://iitbmap-share.<you>.workers.dev/". */
  readonly VITE_SHARE_URL?: string;
  /** Apps Script web app (demo/feedback-sheet.gs) that review mode (?review) posts to. */
  readonly VITE_FEEDBACK_URL?: string;
}
