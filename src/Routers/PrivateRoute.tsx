import { Navigate } from "react-router-dom";
import { readUser } from "@/core/services/authSession";
import { useAnyPermission } from "@/core/services/permissions";

interface PrivateRouteProps {
  children: JSX.Element;
  allowedRoles?: string[];
  /** Lets in users with at least one of these permissions (role names are not needed then). */
  anyPermission?: string[];
}

const PrivateRoute: React.FC<PrivateRouteProps> = ({ children, allowedRoles, anyPermission }) => {
  const user = readUser() as { accessToken?: unknown; roleDTO?: { name?: string } } | null;
  const permitted = useAnyPermission(anyPermission ?? []);

  if (!user || !user.accessToken) {
    return <Navigate to="/login" replace />;
  }
  if (anyPermission && !permitted) {
    return <Navigate to="/" replace />;
  }
  if (
    allowedRoles &&
    !allowedRoles.some(role => role.toLowerCase() === (user.roleDTO?.name ?? "").toLowerCase())
  ) {
    return <Navigate to="/" replace />;
  }

  return children;
};

export default PrivateRoute;
