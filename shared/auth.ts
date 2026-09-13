export type LoginMode = "curator" | "editor";
export interface AuthConfig {
  provider: "privy";
  enabled: boolean;
  appId?: string;
  clientId?: string;
}
