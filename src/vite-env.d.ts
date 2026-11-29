/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_API_URL?: string;
    /** Google OAuth web client id; the Google button is hidden while it is empty. */
    readonly VITE_GOOGLE_CLIENT_ID?: string;
}
