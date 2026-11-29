import axios from "axios";
import { API_BASE_URL } from "./apiConfig";

/**
 * The login answer is stored whole under "user"; its accessToken holds the short-lived JWT (token)
 * and the refresh token (reToken). Refresh tokens rotate: every refresh returns a new pair and the
 * old refresh token stops working, so only one refresh may run at a time (also across tabs).
 */
const USER_KEY = "user";
const PERMISSIONS_KEY = "permissions";
const REFRESH_MARGIN_MS = 60_000;

type StoredUser = {
  id?: number;
  accessToken?: { token?: string; reToken?: string | null; expiration?: string; refreshTokenExpiration?: string | null };
  [key: string]: unknown;
};

export const readUser = (): StoredUser | null => {
  try {
    return JSON.parse(localStorage.getItem(USER_KEY) ?? "null");
  } catch {
    return null;
  }
};

export const saveSession = (user: unknown) => {
  localStorage.setItem(USER_KEY, JSON.stringify(user));
  window.dispatchEvent(new Event("hipocapp:session"));
};

export const clearSession = () => {
  localStorage.removeItem(USER_KEY);
  localStorage.removeItem(PERMISSIONS_KEY);
  window.dispatchEvent(new Event("hipocapp:session"));
};

export const getRefreshToken = (): string => readUser()?.accessToken?.reToken ?? "";

/** True when the access token is missing or expires within a minute. */
export const accessTokenExpiresSoon = (): boolean => {
  const expiration = readUser()?.accessToken?.expiration;
  if (!expiration) return true;
  // The API sends UTC times without a zone suffix.
  const iso = /Z|[+-]\d\d:\d\d$/.test(expiration) ? expiration : `${expiration}Z`;
  return new Date(iso).getTime() - Date.now() < REFRESH_MARGIN_MS;
};

let refreshing: Promise<boolean> | null = null;

const doRefresh = async (): Promise<boolean> => {
  const refreshToken = getRefreshToken();
  if (!refreshToken) return false;
  try {
    const { data } = await axios.post(`${API_BASE_URL}/api/user/Refresh`, { refreshToken, deviceName: "web" });
    if (data?.isSuccess && data?.data?.accessToken?.token) {
      saveSession(data.data);
      return true;
    }
  } catch {
    // Another tab may have refreshed with the same token a moment earlier.
  }
  return getRefreshToken() !== "" && getRefreshToken() !== refreshToken;
};

/** Gets a new token pair. Concurrent callers share one request; tabs take turns through a Web Lock. */
export const refreshSession = (): Promise<boolean> => {
  if (!refreshing) {
    const locks = (navigator as Navigator & { locks?: { request: (name: string, cb: () => Promise<boolean>) => Promise<boolean> } }).locks;
    const startToken = getRefreshToken();
    const run = () => (getRefreshToken() !== startToken && !accessTokenExpiresSoon() ? Promise.resolve(true) : doRefresh());
    refreshing = (locks ? locks.request("hipocapp-refresh", run) : run()).finally(() => {
      refreshing = null;
    });
  }
  return refreshing;
};

/** A valid access token, refreshed first when it is about to expire. Empty when signed out. */
export const getFreshAccessToken = async (): Promise<string> => {
  if (accessTokenExpiresSoon() && getRefreshToken()) {
    await refreshSession();
  }
  return readUser()?.accessToken?.token ?? "";
};

/** Ends this device's session on the server too, then forgets it locally. */
export const logout = async () => {
  const refreshToken = getRefreshToken();
  clearSession();
  if (refreshToken) {
    try {
      await axios.post(`${API_BASE_URL}/api/user/Logout`, { refreshToken });
    } catch {
      // Signing out locally is enough when the server cannot be reached.
    }
  }
};
