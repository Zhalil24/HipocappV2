import React, { useEffect, useState } from "react";
import { useSelector } from "react-redux";
import { RootState } from "@/store/store";

/**
 * A thin bar while the live connection is down. It waits two seconds before showing,
 * so a quick reconnect does not flash on screen.
 */
const ConnectionBanner: React.FC = () => {
    const status = useSelector((s: RootState) => s.chat.connectionStatus);
    const [visible, setVisible] = useState(false);
    const [offline, setOffline] = useState(typeof navigator !== "undefined" && !navigator.onLine);

    useEffect(() => {
        const update = () => setOffline(!navigator.onLine);
        window.addEventListener("online", update);
        window.addEventListener("offline", update);
        return () => {
            window.removeEventListener("online", update);
            window.removeEventListener("offline", update);
        };
    }, []);

    const down = offline || status === "reconnecting";
    useEffect(() => {
        if (!down) {
            setVisible(false);
            return;
        }
        const timer = setTimeout(() => setVisible(true), 2000);
        return () => clearTimeout(timer);
    }, [down]);

    if (!visible) return null;
    return (
        <div role="status" className="flex items-center justify-center gap-2 bg-amber-400/95 px-3 py-1.5 text-xs font-semibold text-[#2B4560] animate-in slide-in-from-top duration-300">
            <span className="h-3 w-3 rounded-full border-2 border-[#2B4560] border-t-transparent animate-spin" />
            {offline ? "İnternet bağlantısı yok. Mesajlar bağlantı gelince gönderilebilir." : "Bağlantı koptu, yeniden bağlanılıyor…"}
        </div>
    );
};

export default ConnectionBanner;
