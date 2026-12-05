import React from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext.jsx";

const DEMO_MODE = import.meta.env.VITE_AFFILIATE_DEMO_MODE === "true";

const ProtectedRoute = ({ children, requiredRole, requiredIndustry, requiredPermission }) => {
  const { isAuthenticated, user, industryType, impersonatedBusiness } = useAuth();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (!DEMO_MODE && user?.role === "affiliate" && user?.affiliateCode && requiredRole !== "affiliate") {
    return <Navigate to="/partners/dashboard" replace />;
  }

  if (user?.role === "super_admin" && !impersonatedBusiness && !user?.business && requiredRole !== "super_admin") {
    return <Navigate to="/admin" replace />;
  }

  const hasRequiredRole = requiredRole === "affiliate"
    ? Boolean(
      user?.affiliateCode
      || ["pending_approval", "active", "rejected", "suspended"].includes(user?.partnerStatus)
    )
    : user?.role === requiredRole;
  if (requiredRole && !hasRequiredRole) {
    return <Navigate to="/app" replace />;
  }

  if (requiredIndustry && industryType !== requiredIndustry) {
    return <Navigate to="/app" replace />;
  }

  const hasPermission = user?.role === "owner"
    || user?.role === "super_admin"
    || user?.permissions?.[requiredPermission] === true
    || (requiredPermission === "canViewBranchInventory" && (
      user?.permissions?.canViewAllBranchInventory === true
      || user?.permissions?.canManageAllBranchInventory === true
      || user?.permissions?.canManageBranchInventory === true
    ))
    || (requiredPermission === "canManageBranchInventory" && (
      user?.permissions?.canManageAllBranchInventory === true
    ));

  if (requiredPermission && !hasPermission) {
    const fallbackPath = user?.permissions?.canAccessPOS === true
      ? "/app/pos"
      : "/app/user-guide";
    return <Navigate to={fallbackPath} replace />;
  }

  return children;
};

export default ProtectedRoute;
