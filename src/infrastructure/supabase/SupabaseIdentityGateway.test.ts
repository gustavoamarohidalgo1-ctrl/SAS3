import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { SupabaseIdentityGateway } from "./SupabaseIdentityGateway";

function session(): Session {
  return {
    access_token: "token",
    refresh_token: "refresh",
    expires_in: 3600,
    token_type: "bearer",
    user: {
      id: "user-1",
      email: "owner@example.com",
      app_metadata: {},
      user_metadata: {},
      aud: "authenticated",
      created_at: "2026-07-27T00:00:00Z",
    },
  };
}

describe("SupabaseIdentityGateway", () => {
  it("obtiene y crea identidades desde sesiones reales", async () => {
    const getSession = vi.fn().mockResolvedValue({
      data: { session: session() },
      error: null,
    });
    const signInWithPassword = vi.fn().mockResolvedValue({
      data: { session: session(), user: session().user },
      error: null,
    });
    const client = {
      auth: {
        getSession,
        signInWithPassword,
      },
    } as unknown as SupabaseClient;
    const gateway = new SupabaseIdentityGateway(client);

    await expect(gateway.getCurrentIdentity()).resolves.toEqual({
      id: "user-1",
      email: "owner@example.com",
    });
    await expect(
      gateway.signIn("owner@example.com", "secret"),
    ).resolves.toEqual({
      id: "user-1",
      email: "owner@example.com",
    });
    expect(signInWithPassword).toHaveBeenCalledWith({
      email: "owner@example.com",
      password: "secret",
    });
  });

  it("propaga errores de autenticación", async () => {
    const error = new Error("invalid credentials");
    const client = {
      auth: {
        signInWithPassword: vi.fn().mockResolvedValue({
          data: { session: null, user: null },
          error,
        }),
      },
    } as unknown as SupabaseClient;

    await expect(
      new SupabaseIdentityGateway(client).signIn("x@example.com", "bad"),
    ).rejects.toBe(error);
  });

  it("revoca las demás sesiones sin cerrar la actual", async () => {
    const signOut = vi.fn().mockResolvedValue({ error: null });
    const gateway = new SupabaseIdentityGateway({ auth: { signOut } } as unknown as SupabaseClient);
    await expect(gateway.terminateOtherSessions()).resolves.toBeUndefined();
    expect(signOut).toHaveBeenCalledWith({ scope: "others" });
  });

  it("administra TOTP y eleva la sesión a aal2", async () => {
    const getAuthenticatorAssuranceLevel = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          currentLevel: "aal1",
          nextLevel: "aal2",
          currentAuthenticationMethods: [],
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          currentLevel: "aal2",
          nextLevel: "aal2",
          currentAuthenticationMethods: [],
        },
        error: null,
      });
    const listFactors = vi.fn()
      .mockResolvedValueOnce({
        data: { all: [], totp: [], phone: [], webauthn: [] },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          all: [],
          totp: [{ id: "factor-1", friendly_name: "CobraClaro" }],
          phone: [],
          webauthn: [],
        },
        error: null,
      });
    const enroll = vi.fn().mockResolvedValue({
      data: {
        id: "factor-1",
        type: "totp",
        totp: { qr_code: "<svg/>", secret: "TOTPSECRET", uri: "otpauth://" },
      },
      error: null,
    });
    const challenge = vi.fn().mockResolvedValue({
      data: { id: "challenge-1", type: "totp", expires_at: 1 },
      error: null,
    });
    const verify = vi.fn().mockResolvedValue({ data: {}, error: null });
    const gateway = new SupabaseIdentityGateway({
      auth: {
        mfa: {
          getAuthenticatorAssuranceLevel,
          listFactors,
          enroll,
          challenge,
          verify,
        },
      },
    } as unknown as SupabaseClient);

    await expect(gateway.getMfaStatus()).resolves.toMatchObject({
      currentLevel: "aal1",
      nextLevel: "aal2",
      verifiedTotpFactors: [],
    });
    await expect(
      gateway.beginTotpEnrollment("CobraClaro"),
    ).resolves.toEqual({
      factorId: "factor-1",
      qrCode: "<svg/>",
      secret: "TOTPSECRET",
    });
    await expect(gateway.verifyTotp("factor-1", "123456")).resolves.toEqual({
      currentLevel: "aal2",
      nextLevel: "aal2",
      verifiedTotpFactors: [{
        id: "factor-1",
        friendlyName: "CobraClaro",
      }],
    });
    expect(challenge).toHaveBeenCalledWith({ factorId: "factor-1" });
    expect(verify).toHaveBeenCalledWith({
      factorId: "factor-1",
      challengeId: "challenge-1",
      code: "123456",
    });
  });
});
