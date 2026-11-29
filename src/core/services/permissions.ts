import { useEffect, useState } from "react";
import { BaseServiceInstance } from "./baseService";

/** Permission names; the same strings as Core.Security.Permissions in the API. */
export const Permissions = {
    UsersManage: "users.manage",
    RolesManage: "roles.manage",
    ContentModerate: "content.moderate",
    CampaignsManage: "campaigns.manage",
    DrawsManage: "draws.manage",
    JobsManage: "jobs.manage",
    ThesisManage: "thesis.manage",
    ChatGroupsManage: "chat.groups.manage",
    ReportsManage: "reports.manage",
    AuditView: "audit.view",
    DashboardView: "dashboard.view",
} as const;

export type Permission = (typeof Permissions)[keyof typeof Permissions];

const KEY = "permissions";
const EVENT = "hipocapp:permissions";

export const getPermissions = (): string[] => {
    try {
        return JSON.parse(localStorage.getItem(KEY) ?? "[]");
    } catch {
        return [];
    }
};

/** Fetched after login; the API checks every request anyway, this only hides what the user cannot do. */
export const loadPermissions = async (): Promise<string[]> => {
    const res = await BaseServiceInstance.get<string[]>("api/user/me/permissions");
    const list = res.isSuccess && Array.isArray(res.data) ? res.data : [];
    localStorage.setItem(KEY, JSON.stringify(list));
    window.dispatchEvent(new Event(EVENT));
    return list;
};

export const hasPermission = (permission: string) => getPermissions().includes(permission);

/** Re-renders when permissions are loaded or the user signs out. */
export const usePermission = (permission: string): boolean => {
    const [allowed, setAllowed] = useState(() => hasPermission(permission));
    useEffect(() => {
        const update = () => setAllowed(hasPermission(permission));
        window.addEventListener(EVENT, update);
        window.addEventListener("hipocapp:session", update);
        window.addEventListener("storage", update);
        return () => {
            window.removeEventListener(EVENT, update);
            window.removeEventListener("hipocapp:session", update);
            window.removeEventListener("storage", update);
        };
    }, [permission]);
    return allowed;
};

/** True when the user has at least one of the permissions. */
export const useAnyPermission = (permissions: string[]): boolean => {
    const key = permissions.join(",");
    const [allowed, setAllowed] = useState(() => permissions.some(hasPermission));
    useEffect(() => {
        const update = () => setAllowed(key.split(",").some(hasPermission));
        update();
        window.addEventListener(EVENT, update);
        window.addEventListener("hipocapp:session", update);
        return () => {
            window.removeEventListener(EVENT, update);
            window.removeEventListener("hipocapp:session", update);
        };
    }, [key]);
    return allowed;
};
