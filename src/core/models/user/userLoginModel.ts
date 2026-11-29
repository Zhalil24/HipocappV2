import { LoginResponseModel } from "./loginResponseModel";

export interface UserLoginModel {
    userName: string;
    password: string;
    deviceName?: string;
}

export interface InitialUserLoginModel {
  data: LoginResponseModel  | null;
  loading: boolean;
  error: string | null;
  isLogin: boolean | null;
  userRole: string | '';
  message: string | '';
  /** e.g. "email_not_confirmed" or "awaiting_approval"; lets the page offer the right next step. */
  code: string | null;
}

export const userLoginModelState: InitialUserLoginModel = {
  data: null,
  loading: false,
  error: null,
  isLogin: false,
  userRole: '',
  message: '',
  code: null,
};
