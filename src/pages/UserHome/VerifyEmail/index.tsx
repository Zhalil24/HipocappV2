import React, { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import logo from "@/layout/layouts/UserHome/Header/logo.png";
import { BaseServiceInstance } from "@/core/services/baseService";

type State = "checking" | "done" | "failed";

/** Opened from the link in the verification e-mail: /verify-email?token=... */
export default function VerifyEmail() {
    const [searchParams] = useSearchParams();
    const token = searchParams.get("token") ?? "";
    const [state, setState] = useState<State>("checking");
    const [message, setMessage] = useState("");
    const [email, setEmail] = useState("");
    const [resent, setResent] = useState("");
    const started = useRef(false);

    useEffect(() => {
        // The token works once; React's double effect in development must not spend it twice.
        if (started.current) return;
        started.current = true;
        if (!token) {
            setState("failed");
            setMessage("Doğrulama bağlantısı eksik.");
            return;
        }
        BaseServiceInstance.post<{ token: string }, unknown>("api/user/VerifyEmail", { token }).then(res => {
            setState(res.isSuccess ? "done" : "failed");
            setMessage(res.message ?? "");
        });
    }, [token]);

    const resend = async (e: React.FormEvent) => {
        e.preventDefault();
        const res = await BaseServiceInstance.post<{ email: string }, unknown>("api/user/ResendVerification", { email });
        setResent(res.message ?? "");
    };

    return (
        <div className="min-h-screen flex items-center justify-center px-4">
            <div className="bg-white border-2 border-[#FFB700] rounded-3xl shadow-2xl p-8 w-full max-w-md space-y-5 text-center animate-in fade-in zoom-in-95 duration-500">
                <div className="mx-auto w-28 h-28 rounded-full bg-[#2b4560] overflow-hidden">
                    <img src={logo} alt="Logo" className="w-full h-full object-cover" />
                </div>

                {state === "checking" && (
                    <div className="flex flex-col items-center gap-3 text-[#2B4560]">
                        <span className="h-8 w-8 rounded-full border-4 border-[#FFB700] border-t-transparent animate-spin" />
                        E-posta adresiniz doğrulanıyor…
                    </div>
                )}

                {state === "done" && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-500">
                        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-green-100 text-3xl text-green-600">✓</div>
                        <p className="text-[#2B4560] font-semibold">{message}</p>
                        <Link to="/login" className="inline-block rounded-full bg-[#2B4560] px-6 py-2.5 font-bold text-white transition hover:scale-105">
                            Giriş yap
                        </Link>
                    </div>
                )}

                {state === "failed" && (
                    <div className="space-y-4 animate-in fade-in duration-500">
                        <p className="text-red-600">{message}</p>
                        <form onSubmit={resend} className="space-y-2 text-left">
                            <label className="block text-sm font-semibold text-[#2B4560]">Yeni bağlantı gönder</label>
                            <div className="flex gap-2">
                                <input
                                    type="email"
                                    required
                                    value={email}
                                    onChange={e => setEmail(e.target.value)}
                                    placeholder="E-posta adresiniz"
                                    className="flex-1 rounded-lg border border-gray-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#FFB700]"
                                />
                                <button type="submit" className="rounded-lg bg-[#2B4560] px-4 py-2 text-sm font-semibold text-white">Gönder</button>
                            </div>
                            {resent && <p className="text-sm text-green-700">{resent}</p>}
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
