import React, { useEffect, useRef, useState } from "react";
import { toast } from "react-toastify";
import { BaseServiceInstance } from "@/core/services/baseService";

type Props = { userId: number; userName: string };

/** "⋮" menu in a conversation: block or report the other user. */
const ChatUserMenu: React.FC<Props> = ({ userId, userName }) => {
    const [open, setOpen] = useState(false);
    const [reporting, setReporting] = useState(false);
    const [reason, setReason] = useState("");
    const box = useRef<HTMLDivElement>(null);

    useEffect(() => {
        const close = (e: MouseEvent) => {
            if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", close);
        return () => document.removeEventListener("mousedown", close);
    }, []);

    const block = async () => {
        setOpen(false);
        if (!window.confirm(`${userName} engellensin mi? Birbirinize mesaj gönderemezsiniz.`)) return;
        const res = await BaseServiceInstance.post(`api/moderation/blocks/${userId}`);
        res.isSuccess ? toast.success(res.message ?? "Kullanıcı engellendi.") : toast.error(res.message ?? "Engellenemedi.");
    };

    const sendReport = async (e: React.FormEvent) => {
        e.preventDefault();
        const res = await BaseServiceInstance.post("api/moderation/reports", { targetType: "user", targetId: userId, reason });
        if (res.isSuccess) {
            toast.success(res.message ?? "Şikâyetiniz alındı.");
            setReporting(false);
            setReason("");
        } else {
            toast.error(res.message ?? "Şikâyet gönderilemedi.");
        }
    };

    return (
        <div ref={box} className="relative">
            <button
                type="button"
                aria-label="Sohbet seçenekleri"
                onClick={() => setOpen(o => !o)}
                className="rounded-lg p-2 text-white/80 transition hover:bg-white/10"
            >
                ⋮
            </button>
            {open && (
                <div className="absolute right-0 z-20 mt-1 w-44 overflow-hidden rounded-xl bg-white text-sm text-gray-800 shadow-xl ring-1 ring-black/10 animate-in fade-in zoom-in-95 duration-150">
                    <button type="button" onClick={() => { setOpen(false); setReporting(true); }} className="block w-full px-4 py-2 text-left hover:bg-gray-100">
                        Şikâyet et
                    </button>
                    <button type="button" onClick={block} className="block w-full px-4 py-2 text-left text-red-600 hover:bg-red-50">
                        Engelle
                    </button>
                </div>
            )}
            {reporting && (
                <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 animate-in fade-in duration-150" onClick={() => setReporting(false)}>
                    <form
                        onSubmit={sendReport}
                        onClick={e => e.stopPropagation()}
                        className="w-full max-w-sm space-y-3 rounded-2xl bg-white p-5 text-gray-800 shadow-2xl animate-in zoom-in-95 duration-200"
                    >
                        <h3 className="font-semibold text-[#2B4560]">{userName} kullanıcısını şikâyet et</h3>
                        <textarea
                            required
                            minLength={3}
                            maxLength={1000}
                            value={reason}
                            onChange={e => setReason(e.target.value)}
                            rows={4}
                            placeholder="Kısaca ne olduğunu yazın"
                            className="w-full rounded-lg border border-gray-300 p-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFB700]"
                        />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setReporting(false)} className="rounded-lg px-3 py-1.5 text-sm hover:bg-gray-100">Vazgeç</button>
                            <button type="submit" className="rounded-lg bg-[#2B4560] px-3 py-1.5 text-sm font-semibold text-white">Gönder</button>
                        </div>
                    </form>
                </div>
            )}
        </div>
    );
};

export default ChatUserMenu;
