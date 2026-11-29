import { GroupMessageModel } from "@/core/models/chatMessage/messageModel";
import { formatTime } from "@/Utilities/helpers/formatDateHelper";
import React, { useEffect, useMemo, useRef, useState, useLayoutEffect } from "react";
import { useNavigate } from "react-router";

export type Peer = { userId: number; userName?: string };

type Props = {
  currentUserId: number;
  groupId: number;
  messages: GroupMessageModel[];
  onSend: (text: string) => void | Promise<void>;
  backgroundUrl?: string;
  peers?: Peer[];
  onRetry?: (message: GroupMessageModel) => void;
  onTyping?: () => void;
  /** Names of members typing right now. */
  typingNames?: string[];
  hasOlder?: boolean;
  onLoadOlder?: () => Promise<unknown> | void;
};

const PALETTE = [
  "#BAE6FD", // sky-200
  "#FBCFE8", // pink-200
  "#DDD6FE", // violet-200
  "#BBF7D0", // green-200
  "#FECDD3", // rose-200
  "#FDE68A", // amber-200
  "#E2E8F0", // slate-200
  "#C7D2FE", // indigo-200
  "#99F6E4", // teal-200
  "#FED7AA", // orange-200
] as const;

const colorForUser = (userId: number) => {
  const idx = ((userId * 2654435761) >>> 0) % PALETTE.length;
  return PALETTE[idx];
};

// Güvenli timestamp parse (NaN ise 0 döner)
const ts = (v: unknown) => {
  const t = Date.parse(String(v ?? ""));
  return Number.isNaN(t) ? 0 : t;
};

const GroupChatWindow: React.FC<Props> = ({
  currentUserId,
  groupId,
  messages,
  onSend,
  peers,
  onRetry,
  onTyping,
  typingNames = [],
  hasOlder = false,
  onLoadOlder,
  backgroundUrl = "https://images.unsplash.com/photo-1532153975070-2e9ab71f1b14?q=80&w=2400&auto=format&fit=crop",
}) => {
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  // İsim aramasını hızlandır (O(1))
  const peerNameById = useMemo(() => {
    const map = new Map<number, string>();
    peers?.forEach((p) => map.set(p.userId, p.userName ?? `Kullanıcı #${p.userId}`));
    return map;
  }, [peers]);

  // Sırala (tarihe göre)
  const sorted = useMemo(
    () => [...messages].sort((a, b) => ts(a.sentAt) - ts(b.sentAt)),
    [messages]
  );

  // Boş mesajları gösterme
  const visible = useMemo(
    () => sorted.filter((m) => String(m.messageText ?? "").trim().length > 0),
    [sorted]
  );

  // Kaydırma yardımcı
  const scrollToBottom = (behavior: ScrollBehavior = "auto") => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
  };

  // İlk açılış / grup değişimi → en alta
  useLayoutEffect(() => {
    const id = requestAnimationFrame(() => scrollToBottom("auto"));
    return () => cancelAnimationFrame(id);
  }, [groupId]);

  // Scroll down for a new last message, not when older messages are added on top.
  const last = visible[visible.length - 1];
  const lastKey = last ? (last.clientMessageId ?? String(last.id ?? last.sentAt)) : "";
  useEffect(() => {
    scrollToBottom("smooth");
  }, [lastKey]);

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
      setText("");
      await onSend(val);
      scrollToBottom("smooth"); // gönderince de en alta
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

  const goToProfile = (uid?: number | null) => {
    if (!uid) return;
    const encodedId = btoa(uid.toString());
    navigate(`/profile/${encodedId}`);
  };

  return (
    <div className="relative h-full w-full">
      <div
        className="absolute inset-0 bg-center bg-cover"
        style={{ backgroundImage: `url(${backgroundUrl})` }}
      />
      <div className="absolute inset-0 bg-black/20" />

      {/* Mevcut yüksekliği koruyorum; istersen flex-1 düzenine çevirebiliriz */}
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
        {visible.map((m, idx) => {
          const mine = m.fromUserId === currentUserId;
          // Keys must be unique per message, otherwise React mixes up bubbles.
          const key = m.clientMessageId ?? (m.id != null ? `id-${m.id}` : `${m.groupId}-${m.fromUserId}-${m.sentAt}-${idx}`);

          if (mine) {
            return (
              <div key={key} className="w-full flex justify-end animate-in fade-in slide-in-from-bottom-1 duration-200">
                <div
                  className={`max-w-[70%] rounded-2xl rounded-tr-none p-3 shadow-md transition-opacity ${m.pending ? "opacity-70" : ""} ${m.failed ? "ring-1 ring-red-400" : ""}`}
                  style={{ backgroundColor: m.failed ? "#FEE2E2" : "#FDE68A", color: "#111827" }}
                >
                  <div className="text-right text-sm font-medium mb-1 whitespace-pre-wrap break-words">
                    {m.messageText}
                  </div>
                  <div className="flex items-center justify-end gap-1 text-[11px] opacity-80">
                    {formatTime(m.sentAt)}
                    {m.failed && (
                      <button type="button" onClick={() => onRetry?.(m)} className="ml-1 font-semibold text-red-600 hover:underline">
                        ⟳ Tekrar dene
                      </button>
                    )}
                    {m.pending && <span className="inline-block h-3 w-3 rounded-full border-2 border-gray-500 border-t-transparent animate-spin" />}
                  </div>
                </div>
              </div>
            );
          }

          const bubbleColor = colorForUser(m.fromUserId);
          const name =
            m.fromUserName ??
            peerNameById.get(m.fromUserId) ??
            `Kullanıcı #${m.fromUserId}`;

          return (
            <div key={key} className="w-full flex items-start gap-2 animate-in fade-in slide-in-from-bottom-1 duration-200">
              <div
                className="max-w-[70%] rounded-2xl rounded-tl-none p-3 shadow-md"
                style={{ backgroundColor: bubbleColor, color: "#111827" }}
              >
                <div
                  className="text-xs font-semibold mb-1 cursor-pointer hover:underline"
                  onClick={() => goToProfile(m.fromUserId)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => (e.key === "Enter" ? goToProfile(m.fromUserId) : null)}
                >
                  {name}
                </div>
                <div className="text-sm mb-1 whitespace-pre-wrap break-words">{m.messageText}</div>
                <div className="text-[11px] opacity-80">{formatTime(m.sentAt)}</div>
              </div>
            </div>
          );
        })}
        {typingNames.length > 0 && (
          <div className="text-xs text-white/90 animate-in fade-in duration-200">
            {typingNames.slice(0, 3).join(", ")} yazıyor…
          </div>
        )}
      </div>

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
            aria-label="Mesaj yaz"
          />
          <button
            onClick={handleSend}
            disabled={sending || !text.trim()}
            className="px-3 py-2 rounded-md bg-yellow-300 disabled:opacity-60 hover:bg-yellow-400 transition"
            title="Gönder"
            aria-label="Gönder"
          >
            ►
          </button>
        </div>
      </div>
    </div>
  );
};

export default GroupChatWindow;
