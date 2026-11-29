import React, { useEffect, useMemo, useState } from "react";
import { toast } from "react-toastify";
import { BaseServiceInstance } from "@/core/services/baseService";
import { RoleDTO } from "@/core/models/role/roleModel";

type PermissionInfo = { name: string; description: string };

const SUPER_ADMIN_ROLE_ID = 1;

/** Ticks permissions per role. Changes apply within a minute, without a new login. */
const RolePermissions: React.FC<{ roles: RoleDTO[] }> = ({ roles }) => {
    const [catalog, setCatalog] = useState<PermissionInfo[]>([]);
    const [roleId, setRoleId] = useState<number | null>(null);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [saving, setSaving] = useState(false);

    useEffect(() => {
        BaseServiceInstance.get<PermissionInfo[]>("api/permissions").then(res => res.isSuccess && setCatalog(res.data ?? []));
    }, []);

    useEffect(() => {
        if (roleId == null) return;
        BaseServiceInstance.get<string[]>(`api/permissions/role/${roleId}`).then(res => setSelected(new Set(res.data ?? [])));
    }, [roleId]);

    const editable = roleId != null && roleId !== SUPER_ADMIN_ROLE_ID;
    const sortedRoles = useMemo(() => [...roles].sort((a: any, b: any) => Number(a.id) - Number(b.id)), [roles]);

    const toggle = (name: string) => {
        if (!editable) return;
        setSelected(prev => {
            const next = new Set(prev);
            next.has(name) ? next.delete(name) : next.add(name);
            return next;
        });
    };

    const save = async () => {
        if (roleId == null) return;
        setSaving(true);
        const res = await BaseServiceInstance.put(`api/permissions/role/${roleId}`, { permissions: [...selected] });
        setSaving(false);
        res.isSuccess ? toast.success(res.message ?? "Yetkiler kaydedildi.") : toast.error(res.message ?? "Kaydedilemedi.");
    };

    return (
        <section className="mt-8 rounded-2xl border border-gray-200 bg-white p-5 shadow-sm dark:border-gray-800 dark:bg-neutral-900">
            <h2 className="mb-1 text-lg font-semibold">Rol yetkileri</h2>
            <p className="mb-4 text-sm text-gray-500">Bir rol seçin ve o rolün yapabileceklerini işaretleyin. Süper yönetici her zaman tüm yetkilere sahiptir.</p>
            <div className="mb-4 flex flex-wrap gap-2">
                {sortedRoles.map((r: any) => (
                    <button
                        key={r.id}
                        type="button"
                        onClick={() => setRoleId(Number(r.id))}
                        className={`rounded-full px-4 py-1.5 text-sm transition ${roleId === Number(r.id) ? "bg-[#2B4560] text-white shadow" : "bg-gray-100 text-gray-700 hover:bg-gray-200 dark:bg-neutral-800 dark:text-gray-200"}`}
                    >
                        {r.name}
                    </button>
                ))}
            </div>
            {roleId != null && (
                <div className="space-y-2 animate-in fade-in duration-200">
                    {catalog.map(p => (
                        <label key={p.name} className={`flex items-center gap-3 rounded-lg p-2 ${editable ? "cursor-pointer hover:bg-gray-50 dark:hover:bg-neutral-800" : "opacity-70"}`}>
                            <input type="checkbox" className="h-4 w-4 accent-[#2B4560]" checked={!editable || selected.has(p.name)} disabled={!editable} onChange={() => toggle(p.name)} />
                            <span className="text-sm">{p.description}</span>
                            <code className="ml-auto text-xs text-gray-400">{p.name}</code>
                        </label>
                    ))}
                    {editable && (
                        <div className="pt-2 text-right">
                            <button type="button" onClick={save} disabled={saving} className="rounded-lg bg-[#2B4560] px-5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-60">
                                {saving ? "Kaydediliyor…" : "Kaydet"}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </section>
    );
};

export default RolePermissions;
