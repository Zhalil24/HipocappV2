import React, { useEffect, useRef } from "react";

declare global {
    interface Window {
        google?: {
            accounts: {
                id: {
                    initialize: (options: { client_id: string; callback: (response: { credential: string }) => void; ux_mode?: string }) => void;
                    renderButton: (element: HTMLElement, options: Record<string, unknown>) => void;
                };
            };
        };
    }
}

const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
const SCRIPT_SRC = "https://accounts.google.com/gsi/client";

let scriptPromise: Promise<void> | null = null;
const loadScript = () => {
    if (!scriptPromise) {
        scriptPromise = new Promise((resolve, reject) => {
            const script = document.createElement("script");
            script.src = SCRIPT_SRC;
            script.async = true;
            script.onload = () => resolve();
            script.onerror = () => {
                scriptPromise = null;
                reject(new Error("Google script could not be loaded"));
            };
            document.head.appendChild(script);
        });
    }
    return scriptPromise;
};

/**
 * "Google ile devam et". Hidden until VITE_GOOGLE_CLIENT_ID is set at build time.
 * Google returns an ID token; the API checks it and signs the user in.
 */
const GoogleSignInButton: React.FC<{ onCredential: (idToken: string) => void }> = ({ onCredential }) => {
    const container = useRef<HTMLDivElement>(null);
    const callback = useRef(onCredential);
    callback.current = onCredential;

    useEffect(() => {
        if (!CLIENT_ID) return;
        let cancelled = false;
        loadScript()
            .then(() => {
                if (cancelled || !container.current || !window.google) return;
                window.google.accounts.id.initialize({ client_id: CLIENT_ID, callback: r => callback.current(r.credential) });
                window.google.accounts.id.renderButton(container.current, {
                    theme: "outline", size: "large", text: "continue_with", shape: "pill", locale: "tr", width: 320,
                });
            })
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);

    if (!CLIENT_ID) return null;
    return (
        <div className="flex flex-col items-center gap-3 animate-in fade-in duration-500">
            <div className="flex items-center w-full gap-3 text-xs text-gray-400">
                <span className="flex-1 h-px bg-gray-200" />veya<span className="flex-1 h-px bg-gray-200" />
            </div>
            <div ref={container} />
        </div>
    );
};

export default GoogleSignInButton;
