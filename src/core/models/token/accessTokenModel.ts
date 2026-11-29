export interface AccessToken {
  token: string;
  reToken: string | null;
  expiration: string;
  refreshTokenExpiration?: string | null;
}