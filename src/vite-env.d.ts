/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_GIT_SHA?: string;
  readonly VITE_GIT_TIME?: string;
  readonly VITE_STATIC_URL?: string;
  readonly VITE_GOOGLE_ANALYTICS?: string;
  readonly VITE_LOCAL_TREE_AVAILABLE?: string;
  readonly VITE_LOCAL_CHRONICLE_AVAILABLE?: string;
  readonly VITE_LOCAL_DEFAULT_INDI?: string;
  readonly VITE_LOCAL_TITLE?: string;
  readonly VITE_LOCAL_BOOKMARKS?: string;
  readonly VITE_LOCAL_DEFAULT_GEN_UP?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
