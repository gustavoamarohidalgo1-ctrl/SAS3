import type { Session, SupabaseClient } from "@supabase/supabase-js";
import type {
  AuthIdentity,
  IdentityGateway,
  MfaStatus,
} from "../../domain/contracts/IdentityGateway";

function identityFromSession(session: Session | null): AuthIdentity | null {
  if (!session) return null;
  const email = session.user.email;
  if (!email) throw new Error("La cuenta autenticada no tiene correo.");
  return { id: session.user.id, email };
}

function assuranceLevel(value: string | null): "aal1" | "aal2" {
  return value === "aal2" ? "aal2" : "aal1";
}

export class SupabaseIdentityGateway implements IdentityGateway {
  constructor(private readonly client: SupabaseClient) {}

  async getCurrentIdentity(): Promise<AuthIdentity | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error) throw error;
    return identityFromSession(data.session);
  }

  async signIn(email: string, password: string): Promise<AuthIdentity> {
    const { data, error } = await this.client.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
    const identity = identityFromSession(data.session);
    if (!identity) throw new Error("Supabase no devolvió una sesión válida.");
    return identity;
  }

  async signOut(): Promise<void> {
    const { error } = await this.client.auth.signOut();
    if (error) throw error;
  }

  async terminateOtherSessions(): Promise<void> {
    const { error } = await this.client.auth.signOut({ scope: "others" });
    if (error) throw error;
  }

  onAuthChange(listener: (identity: AuthIdentity | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => {
      listener(identityFromSession(session));
    });
    return () => data.subscription.unsubscribe();
  }

  async getMfaStatus(): Promise<MfaStatus> {
    const [assurance, factors] = await Promise.all([
      this.client.auth.mfa.getAuthenticatorAssuranceLevel(),
      this.client.auth.mfa.listFactors(),
    ]);
    if (assurance.error) throw assurance.error;
    if (factors.error) throw factors.error;
    return {
      currentLevel: assuranceLevel(assurance.data.currentLevel),
      nextLevel: assuranceLevel(assurance.data.nextLevel),
      verifiedTotpFactors: factors.data.totp.map((factor) => ({
        id: factor.id,
        friendlyName: factor.friendly_name ?? "Aplicación autenticadora",
      })),
    };
  }

  async beginTotpEnrollment(friendlyName: string) {
    const { data, error } = await this.client.auth.mfa.enroll({
      factorType: "totp",
      friendlyName,
    });
    if (error) throw error;
    return {
      factorId: data.id,
      qrCode: data.totp.qr_code,
      secret: data.totp.secret,
    };
  }

  async verifyTotp(factorId: string, code: string): Promise<MfaStatus> {
    const challenge = await this.client.auth.mfa.challenge({ factorId });
    if (challenge.error) throw challenge.error;
    const verification = await this.client.auth.mfa.verify({
      factorId,
      challengeId: challenge.data.id,
      code,
    });
    if (verification.error) throw verification.error;
    return this.getMfaStatus();
  }
}
