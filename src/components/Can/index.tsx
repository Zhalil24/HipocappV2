import React from "react";
import { usePermission } from "@/core/services/permissions";

/** Renders its children only for users with the permission. */
const Can: React.FC<{ permission: string; children: React.ReactNode; fallback?: React.ReactNode }> = ({ permission, children, fallback = null }) =>
    usePermission(permission) ? <>{children}</> : <>{fallback}</>;

export default Can;
