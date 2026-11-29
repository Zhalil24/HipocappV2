import React, { useEffect, useState } from "react";
import { toast } from "react-toastify";
import { BaseServiceInstance } from "@/core/services/baseService";

type Report = {
    id: number;
    reporterUserName: string;
    targetType: string;
    targetId: number;
    reason: string;
    createdAt: string;
    resolvedAt: string | null;
};

const TARGET_LABEL: Record<string, string> = { user: "Kullanıcı", message: "Mesaj", groupMessage: "Grup mesajı", entry: "Yorum" };

/** Open user reports; a moderator closes them after looking. */
const ReportList: React.FC = () => {
    const [reports, setReports] = useState<Report[]>([]);
    const [showResolved, setShowResolved] = useState(false);

    const load = () =>
        BaseServiceInstance.get<Report[]>("api/moderation/reports", { includeResolved: showResolved }).then(res => setReports(res.data ?? []));

    useEffect(() => {
        load();
    }, [showResolved]);

    const resolve = async (id: number) => {
        const res = await BaseServiceInstance.post(`api/moderation/reports/${id}/resolve`);
        if (res.isSuccess) {
            toast.success("Şikâyet kapatıldı.");
            load();
        }
    };

    return (
        <div className="space-y-4">
            <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={showResolved} onChange={e => setShowResolved(e.target.checked)} /> Kapatılanları da göster
            </label>
            {reports.length === 0 ? (
                <p className="text-sm text-gray-500">Şikâyet yok.</p>
            ) : (
                <ul className="space-y-2">
                    {reports.map(r => (
                        <li key={r.id} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm animate-in fade-in duration-200 dark:border-gray-800 dark:bg-neutral-900">
                            <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{TARGET_LABEL[r.targetType] ?? r.targetType} #{r.targetId}</span>
                                <span>@{r.reporterUserName}</span>
                                <span>{new Date(r.createdAt).toLocaleString("tr-TR")}</span>
                                {r.resolvedAt && <span className="text-green-600">Kapatıldı</span>}
                            </div>
                            <p className="mt-2 whitespace-pre-wrap text-sm">{r.reason}</p>
                            {!r.resolvedAt && (
                                <div className="mt-3 text-right">
                                    <button type="button" onClick={() => resolve(r.id)} className="rounded-lg bg-[#2B4560] px-3 py-1.5 text-xs font-semibold text-white">İncelendi, kapat</button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

export default ReportList;
