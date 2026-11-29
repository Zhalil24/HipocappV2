/** Every API answer has this shape: isSuccess, the data and a message for the user. */
export interface BaseResponseModel<T> {
  isSuccess: boolean;
  data: T | null;
  message?: string;
  /** Stable reason for a failure, e.g. "email_not_confirmed" (see ResultCodes in the API). */
  code?: string;
  error?: string;
}
