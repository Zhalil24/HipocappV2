import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { BaseServiceInstance } from "@/core/services/baseService";
import { clearSession } from "@/core/services/authSession";
import hubService from "@/core/hubService/hubService";

type Preferences = {
    notifyPrivateMessages: boolean;
    notifyGroupMessages: boolean;
    notificationPreview: boolean;
    showOnlineStatus: boolean;
};

type BlockedUser = { userId: number; userName: string; blockedAt: string };

const Toggle: React.FC<{ label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }> = ({ label, hint, checked, onChange }) => (
    <label className="flex cursor-pointer items-start justify-between gap-4 rounded-xl bg-gray-800/60 p-3 transition hover:bg-gray-800">
        <span>
            <span className="block text-sm font-medium text-white">{label}</span>
            {hint && <span className="block text-xs text-gray-400">{hint}</span>}
        </span>
        <span className="relative mt-0.5 inline-flex h-6 w-11 shrink-0">
            <input type="checkbox" className="peer sr-only" checked={checked} onChange={e => onChange(e.target.checked)} />
            <span className="absolute inset-0 rounded-full bg-gray-600 transition peer-checked:bg-cyan-600" />
            <span className="absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform peer-checked:translate-x-5" />
        </span>
    </label>
);

/** Notifications, privacy, blocked users, sessions and account deletion. */
const AccountSettings: React.FC = () => {
    const [prefs, setPrefs] = useState<Preferences | null>(null);
    const [browserPermission, setBrowserPermission] = useState<NotificationPermission | "unsupported">(
        typeof Notification === "undefined" ? "unsupported" : Notification.permission
    );
    const [browserEnabled, setBrowserEnabled] = useState(localStorage.getItem("notifyInBrowser") !== "false");
    const [blocked, setBlocked] = useState<BlockedUser[]>([]);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [password, setPassword] = useState("");

    useEffect(() => {
        BaseServiceInstance.get<Preferences>("api/notifications/preferences").then(res => res.isSuccess && res.data && setPrefs(res.data));
        BaseServiceInstance.get<BlockedUser[]>("api/moderation/blocks").then(res => res.isSuccess && setBlocked(res.data ?? []));
    }, []);

    const save = async (next: Preferences) => {
        setPrefs(next);
        const res = await BaseServiceInstance.put<Preferences, Preferences>("api/notifications/preferences", next);
        if (!res.isSuccess) toast.error(res.message ?? "Ayarlar kaydedilemedi.");
    };

    /** Asked only when the user presses the button, never on page load. */
    const askBrowserPermission = async () => {
        if (typeof Notification === "undefined") return;
        const result = await Notification.requestPermission();
        setBrowserPermission(result);
        if (result === "granted") {
            localStorage.setItem("notifyInBrowser", "true");
            setBrowserEnabled(true);
            toast.success("Bu tarayıcıda bildirimler açıldı.");
        }
    };

    const toggleBrowser = (value: boolean) => {
        localStorage.setItem("notifyInBrowser", String(value));
        setBrowserEnabled(value);
    };

    const unblock = async (userId: number) => {
        const res = await BaseServiceInstance.delete(`api/moderation/blocks/${userId}`);
        if (res.isSuccess) setBlocked(list => list.filter(b => b.userId !== userId));
    };

    const logoutEverywhere = async () => {
        if (!window.confirm("Tüm cihazlardaki oturumlar kapatılsın mı?")) return;
        await BaseServiceInstance.post("api/user/LogoutAll");
        await hubService.stopConnection();
        clearSession();
        window.location.assign("/login");
    };

    const deleteAccount = async (e: React.FormEvent) => {
        e.preventDefault();
        const res = await BaseServiceInstance.delete<unknown>("api/user/me", { data: { password } });
        if (res.isSuccess) {
            await hubService.stopConnection();
            clearSession();
            window.location.assign("/login");
        } else {
            toast.error(res.message ?? "Hesap silinemedi.");
        }
    };

    return (
        <div className="space-y-8 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-cyan-400">Bildirimler</h2>
                {browserPermission === "unsupported" ? (
                    <p className="text-sm text-gray-400">Bu tarayıcı bildirimleri desteklemiyor.</p>
                ) : browserPermission === "granted" ? (
                    <Toggle label="Bu tarayıcıda bildirim göster" hint="Sekme arka plandayken yeni mesajlar için" checked={browserEnabled} onChange={toggleBrowser} />
                ) : (
                    <div className="flex items-center justify-between gap-4 rounded-xl bg-gray-800/60 p-3">
                        <span className="text-sm text-gray-300">
                            {browserPermission === "denied"
                                ? "Bildirim izni tarayıcı ayarlarından kapatılmış."
                                : "Yeni mesajlarda bildirim almak ister misiniz?"}
                        </span>
                        {browserPermission === "default" && (
                            <button type="button" onClick={askBrowserPermission} className="rounded-lg bg-cyan-600 px-3 py-1.5 text-sm font-semibold text-white transition hover:bg-cyan-500">
                                İzin ver
                            </button>
                        )}
                    </div>
                )}
                {prefs && (
                    <>
                        <Toggle label="Özel mesaj bildirimleri" checked={prefs.notifyPrivateMessages} onChange={v => save({ ...prefs, notifyPrivateMessages: v })} />
                        <Toggle label="Grup mesajı bildirimleri" checked={prefs.notifyGroupMessages} onChange={v => save({ ...prefs, notifyGroupMessages: v })} />
                        <Toggle label="Bildirimde mesaj içeriğini göster" hint="Kapalıyken sadece 'Yeni mesajınız var' yazar" checked={prefs.notificationPreview} onChange={v => save({ ...prefs, notificationPreview: v })} />
                    </>
                )}
            </section>

            {prefs && (
                <section className="space-y-3">
                    <h2 className="text-lg font-semibold text-cyan-400">Gizlilik</h2>
                    <Toggle label="Çevrimiçi durumumu göster" hint="Değişiklik bir sonraki bağlantıda geçerli olur" checked={prefs.showOnlineStatus} onChange={v => save({ ...prefs, showOnlineStatus: v })} />
                </section>
            )}

            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-cyan-400">Engellenen kullanıcılar</h2>
                {blocked.length === 0 ? (
                    <p className="text-sm text-gray-400">Engellediğiniz kimse yok.</p>
                ) : (
                    <ul className="divide-y divide-gray-700 rounded-xl bg-gray-800/60">
                        {blocked.map(b => (
                            <li key={b.userId} className="flex items-center justify-between p-3 text-sm">
                                <span>@{b.userName}</span>
                                <button type="button" onClick={() => unblock(b.userId)} className="rounded-lg px-3 py-1 text-cyan-400 hover:bg-gray-700">Engeli kaldır</button>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="space-y-3">
                <h2 className="text-lg font-semibold text-cyan-400">Oturumlar</h2>
                <button type="button" onClick={logoutEverywhere} className="rounded-lg bg-gray-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-gray-600">
                    Tüm cihazlardan çıkış yap
                </button>
            </section>

            <section className="space-y-3 rounded-xl border border-red-500/40 p-4">
                <h2 className="text-lg font-semibold text-red-400">Hesabı sil</h2>
                <p className="text-sm text-gray-400">
                    Kişisel bilgileriniz silinir ve hesabınız kapatılır. Yazdığınız içerikler "Silinmiş Kullanıcı" adıyla kalır. Bu işlem geri alınamaz.
                </p>
                {!deleteOpen ? (
                    <button type="button" onClick={() => setDeleteOpen(true)} className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500">
                        Hesabımı sil
                    </button>
                ) : (
                    <form onSubmit={deleteAccount} className="flex flex-col gap-2 sm:flex-row animate-in fade-in duration-200">
                        <input
                            type="password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            placeholder="Onay için şifreniz"
                            className="flex-1 rounded-lg border border-gray-600 bg-gray-900 px-3 py-2 text-sm text-white focus:outline-none focus:ring-2 focus:ring-red-500"
                        />
                        <button type="submit" className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white">Kalıcı olarak sil</button>
                        <button type="button" onClick={() => setDeleteOpen(false)} className="rounded-lg px-4 py-2 text-sm text-gray-300 hover:bg-gray-700">Vazgeç</button>
                    </form>
                )}
            </section>
        </div>
    );
};

export default AccountSettings;
