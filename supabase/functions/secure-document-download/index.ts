import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { requireUserJwt } from "../_shared/require-auth.ts";
import {
  supabasePublishableKey,
  supabaseSecretKey,
} from "../_shared/supabase-keys.ts";

Deno.serve(async (request) => {
  if (request.method !== "POST") {
    return Response.json({ error: "Método no permitido." }, { status: 405 });
  }
  const authorization = request.headers.get("Authorization");
  if (!authorization) {
    return Response.json({ error: "Sesión requerida." }, { status: 401 });
  }
  const userClient = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabasePublishableKey(),
    { global: { headers: { Authorization: authorization } } },
  );
  const user = await requireUserJwt(authorization);
  if (!user) {
    return Response.json({ error: "Sesión inválida." }, { status: 401 });
  }
  const body = await request.json().catch(() => ({})) as {
    documentId?: unknown;
  };
  if (typeof body.documentId !== "string") {
    return Response.json({ error: "Documento inválido." }, { status: 400 });
  }
  const authorized = await userClient.rpc(
    "authorize_secure_document_download",
    { requested_document_id: body.documentId },
  );
  if (authorized.error) {
    return Response.json({ error: "Documento no disponible." }, { status: 404 });
  }
  const evidence = authorized.data as {
    storagePath: string;
    fileName: string;
    checksumSha256: string;
    expiresAt: string;
  };
  const service = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const signed = await service.storage.from("secure-documents")
    .createSignedUrl(evidence.storagePath, 300, {
      download: evidence.fileName,
    });
  if (signed.error) {
    return Response.json({ error: "No se pudo firmar la descarga." }, {
      status: 500,
    });
  }
  return Response.json({
    url: signed.data.signedUrl,
    fileName: evidence.fileName,
    checksumSha256: evidence.checksumSha256,
    expiresAt: evidence.expiresAt,
  }, { headers: { "Cache-Control": "private, no-store" } });
});
