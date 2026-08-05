export interface AuthIdentity {
  id: string;
  email: string;
}

export interface MfaStatus {
  currentLevel: "aal1" | "aal2";
  nextLevel: "aal1" | "aal2";
  verifiedTotpFactors: Array<{
    id: string;
    friendlyName: string;
  }>;
}

export interface TotpEnrollment {
  factorId: string;
  qrCode: string;
  secret: string;
}

export interface IdentityGateway {
  getCurrentIdentity(): Promise<AuthIdentity | null>;
  signIn(email: string, password: string): Promise<AuthIdentity>;
  signOut(): Promise<void>;
  terminateOtherSessions?(): Promise<void>;
  onAuthChange(listener: (identity: AuthIdentity | null) => void): () => void;
  getMfaStatus(): Promise<MfaStatus>;
  beginTotpEnrollment(friendlyName: string): Promise<TotpEnrollment>;
  verifyTotp(factorId: string, code: string): Promise<MfaStatus>;
}
