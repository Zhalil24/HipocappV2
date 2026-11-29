import { MessageModel } from "@/core/models/chatMessage/messageModel";
import { formatTime } from "@/Utilities/helpers/formatDateHelper";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { mediaUrl } from "@/core/services/apiConfig";


type Props = {
    currentUserId: number;
    messages: MessageModel[];
    onSend: (text: string) => void | Promise<void>;
    backgroundUrl?: string;
    peer?: { id: number; username: string; };
    /** Sends a failed message again with the same client id (never duplicated). */
    onRetry?: (message: MessageModel) => void;
    /** Called while the user types; the parent throttles the signal. */
    onTyping?: () => void;
    /** The other user is typing right now. */
    peerTyping?: boolean;
    /** Older messages exist on the server. */
    hasOlder?: boolean;
    onLoadOlder?: () => Promise<unknown> | void;
};


const ChatWindow: React.FC<Props> = ({
    currentUserId,
    messages,
    onSend,
    peer,
    onRetry,
    onTyping,
    peerTyping = false,
    hasOlder = false,
    onLoadOlder,
    backgroundUrl = "https://images.unsplash.com/photo-1532153975070-2e9ab71f1b14?q=80&w=2400&auto=format&fit=crop", // yıldızlı bir görsel
}) => {
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const scrollRef = useRef<HTMLDivElement>(null);

    const toMs = (d: string | number | Date) => {
        const t = new Date(d).getTime();
        return Number.isNaN(t) ? 0 : t;
    };

    const sorted = useMemo(
        () =>
            [...messages].sort(
                (a, b) => new Date(a.sentAt).getTime() - new Date(b.sentAt).getTime()
            ),
        [messages]
    );

    // Scroll down for a new last message, not when older messages are added on top.
    const last = sorted[sorted.length - 1];
    const lastKey = last ? (last.clientMessageId ?? String(last.id)) : "";
    useEffect(() => {
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" });
    }, [lastKey, peerTyping]);

    const [loadingOlder, setLoadingOlder] = useState(false);
    const loadOlder = async () => {
        const el = scrollRef.current;
        if (!el || !onLoadOlder || loadingOlder) return;
        const fromBottom = el.scrollHeight - el.scrollTop;
        setLoadingOlder(true);
        try {
            await onLoadOlder();
        } finally {
            setLoadingOlder(false);
            // Keep the message the user was looking at in place.
            requestAnimationFrame(() => {
                if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight - fromBottom;
            });
        }
    };

    const handleSend = async () => {
        const val = text.trim();
        if (!val || sending) return;
        try {
            setSending(true);
            // The message appears at once (optimistic); the box is free for the next one.
            setText("");
            await onSend(val);
        } finally {
            setSending(false);
        }
    };

    const onKeyDown: React.KeyboardEventHandler<HTMLInputElement> = (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            handleSend();
        }
    };

    return (
        <div className="relative h-full w-full">
            {/* arkaplan */}
            <div
                className="absolute inset-0 bg-center bg-cover"
                style={{ backgroundImage: `url(${backgroundUrl})` }}
            />
            <div className="absolute inset-0 bg-black/20" />

            {/* mesajlar */}
            <div
                ref={scrollRef}
                className="relative h-[calc(80vh-56px-72px)] overflow-y-auto p-4 space-y-3"
            >
                {hasOlder && (
                    <div className="flex justify-center">
                        <button
                            type="button"
                            onClick={loadOlder}
                            disabled={loadingOlder}
                            className="rounded-full bg-white/80 px-4 py-1 text-xs font-semibold text-gray-700 shadow transition hover:bg-white disabled:opacity-60"
                        >
                            {loadingOlder ? "Yükleniyor…" : "Daha eski mesajlar"}
                        </button>
                    </div>
                )}
                {sorted.map((m, idx) => {
                    const mine = m.fromUserId === currentUserId;
                    const key = m.clientMessageId ?? m.id ?? `${m.fromUserId}-${m.toUserId}-${idx}-${toMs(m.sentAt)}`;

                    if (mine) {
                        // SAĞ: kendi mesajın
                        return (
                            <div key={key} className="w-full flex justify-end animate-in fade-in slide-in-from-bottom-1 duration-200">
                                <div className={`max-w-[70%] text-gray-900 rounded-2xl rounded-tr-none p-3 shadow-md transition-opacity ${m.failed ? "bg-red-100/95 ring-1 ring-red-300" : "bg-yellow-300/90"} ${m.pending ? "opacity-70" : ""}`}>
                                    <div className="text-right text-sm font-medium mb-1 whitespace-pre-wrap break-words">
                                        {m.messageText}
                                    </div>
                                    <div className="flex items-center justify-end gap-1 text-[11px] text-gray-700">
                                        {formatTime(m.sentAt)}
                                        {m.failed ? (
                                            <button
                                                type="button"
                                                onClick={() => onRetry?.(m)}
                                                className="ml-1 font-semibold text-red-600 hover:underline"
                                                title="Tekrar gönder"
                                            >
                                                ⟳ Tekrar dene
                                            </button>
                                        ) : m.pending ? (
                                            <span title="Gönderiliyor" className="inline-block h-3 w-3 rounded-full border-2 border-gray-500 border-t-transparent animate-spin" />
                                        ) : (
                                            <span title={m.isRead ? "Okundu" : "İletildi"} className={m.isRead ? "text-sky-600 font-bold" : "text-gray-500"}>
                                                {m.isRead ? "✓✓" : "✓"}
                                            </span>
                                        )}
                                    </div>
                                </div>
                            </div>
                        );
                    }

                    // SOL: karşı taraf (isim dışarıdan peer.name)
                    return (
                        <div key={key} className="w-full flex items-start gap-2 animate-in fade-in slide-in-from-bottom-1 duration-200">
                            {/* Opsiyonel avatar */}
                            {/* <img
                src={peer?.photoUrl ? mediaUrl(peer.photoUrl) : logo}
                className="w-8 h-8 rounded-full object-cover ring-2 ring-white/10 mt-0.5"
                alt={peer?.name ?? "user"}
              /> */}

                            <div className="max-w-[70%] bg-gray-100/90 text-gray-900 rounded-2xl rounded-tl-none p-3 shadow-md">
                                {peer?.username && (
                                    <div className="text-xs font-semibold text-indigo-600 mb-1">
                                        {peer.username}
                                    </div>
                                )}
                                <div className="text-sm mb-1 whitespace-pre-wrap break-words">{m.messageText}</div>
                                <div className="text-[11px] text-gray-600">{formatTime(m.sentAt)}</div>
                            </div>
                        </div>
                    );
                })}
                {peerTyping && (
                    <div className="flex items-center gap-2 animate-in fade-in duration-200">
                        <div className="flex items-center gap-1 rounded-2xl rounded-tl-none bg-gray-100/90 px-3 py-2 shadow-md">
                            <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce [animation-delay:-0.3s]" />
                            <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce [animation-delay:-0.15s]" />
                            <span className="h-2 w-2 rounded-full bg-gray-500 animate-bounce" />
                        </div>
                        <span className="text-xs text-white/90">{peer?.username} yazıyor…</span>
                    </div>
                )}
            </div>

            {/* giriş alanı */}
            <div className="absolute bottom-0 left-0 right-0 p-3">
                <div className="flex items-center gap-2 bg-white rounded-lg shadow ring-1 ring-black/5 px-2">
                    <input
                        className="flex-1 px-3 py-3 outline-none text-gray-800 placeholder:text-gray-400 bg-transparent"
                        placeholder="Mesajınızı yazınız..."
                        value={text}
                        onChange={(e) => {
                            setText(e.target.value);
                            if (e.target.value) onTyping?.();
                        }}
                        onKeyDown={onKeyDown}
                    />
                    <button
                        onClick={handleSend}
                        disabled={sending || !text.trim()}
                        className="px-3 py-2 rounded-md bg-yellow-300 disabled:opacity-60 hover:bg-yellow-400 active:scale-95 transition"
                        title="Gönder"
                    >
                        ►
                    </button>
                </div>
            </div>
        </div>
    );
};
export default ChatWindow;
