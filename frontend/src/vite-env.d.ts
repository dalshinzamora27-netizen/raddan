/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ASSISTANT_URL?: string
  readonly VITE_MEDIA_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
