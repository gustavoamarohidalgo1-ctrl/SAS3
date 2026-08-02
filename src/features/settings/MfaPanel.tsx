import { KeyRound } from "lucide-react";
import { useEffect, useState } from "react";
import { useCobraClaroSession } from "../../application/providers/CobraClaroSlices";
import type {
  MfaStatus,
  TotpEnrollment,
} from "../../domain/contracts/IdentityGateway";

export function MfaPanel() {
  const { runtime, loadMfaStatus, beginTotpEnrollment, verifyTotp } =
    useCobraClaroSession();
  const [status, setStatus] = useState<MfaStatus | null>(null);
  const [enrollment, setEnrollment] = useState<TotpEnrollment | null>(null);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (runtime !== "supabase") return;
    let active = true;
    void loadMfaStatus()
      .then((loaded) => {
        if (active) setStatus(loaded);
      })
      .catch((cause: unknown) => {
        if (active) {
          setError(
            cause instanceof Error ? cause.message : "No se pudo consultar MFA.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [loadMfaStatus, runtime]);

  if (runtime !== "supabase") {
    return (
      <article className="setting-card">
        <div className="setting-icon"><KeyRound size={22} /></div>
        <div>
          <h3>Autenticación reforzada</h3>
          <p>MFA se activa al conectar el runtime autoritativo.</p>
        </div>
        <button disabled>Modo demo</button>
      </article>
    );
  }

  const factorId =
    enrollment?.factorId ?? status?.verifiedTotpFactors[0]?.id ?? "";
  const verify = async () => {
    setBusy(true);
    setError("");
    try {
      const elevated = await verifyTotp(factorId, code);
      setStatus(elevated);
      setEnrollment(null);
      setCode("");
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "No se pudo verificar el código.",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <article className="setting-card mfa-setting">
      <div className="setting-icon"><KeyRound size={22} /></div>
      <div>
        <h3>Autenticación reforzada</h3>
        <p>
          {status?.currentLevel === "aal2"
            ? "Sesión protegida con dos factores."
            : "Los cambios administrativos requieren un código TOTP."}
        </p>
        {enrollment && (
          <div className="mfa-enrollment">
            <img
              alt="Código QR para configurar la aplicación autenticadora"
              src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(enrollment.qrCode)}`}
            />
            <p>
              Clave manual: <code>{enrollment.secret}</code>
            </p>
          </div>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {status && status.currentLevel !== "aal2" && factorId && (
          <div className="mfa-verification">
            <input
              aria-label="Código TOTP"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={6}
              onChange={(event) =>
                setCode(event.target.value.replace(/\D/gu, "").slice(0, 6))
              }
              placeholder="000000"
              value={code}
            />
            <button disabled={busy || code.length !== 6} onClick={verify}>
              {busy ? "Verificando…" : "Verificar"}
            </button>
          </div>
        )}
      </div>
      {!enrollment &&
        status &&
        status.currentLevel !== "aal2" &&
        status.verifiedTotpFactors.length === 0 && (
          <button
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError("");
              try {
                setEnrollment(
                  await beginTotpEnrollment("CobraClaro Administrador"),
                );
              } catch (cause) {
                setError(
                  cause instanceof Error
                    ? cause.message
                    : "No se pudo activar MFA.",
                );
              } finally {
                setBusy(false);
              }
            }}
          >
            Activar MFA
          </button>
        )}
      {status?.currentLevel === "aal2" && <button disabled>AAL2 activo</button>}
    </article>
  );
}
