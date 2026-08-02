import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

interface DocumentJob {
  document_id: string;
  organization_id: string;
  file_name: string;
  kind: string;
  lease_generation: number;
  payload: Record<string, unknown>;
}

function escapePdf(value: string) {
  return value.replaceAll("\\", "\\\\").replaceAll("(", "\\(")
    .replaceAll(")", "\\)").replace(/[^\x20-\x7E]/gu, "?");
}

function renderPdf(job: DocumentJob): Uint8Array {
  const title = job.kind === "statement"
    ? "Estado de cuenta informativo"
    : "Resumen informativo de factura";
  const lines = [
    title,
    "Este archivo no reemplaza un comprobante tributario oficial.",
    `Cliente: ${String(job.payload.clientName ?? "")}`,
    `Documento: ${String(job.payload.invoiceNumber ?? "No aplica")}`,
    `Importe: ${String(job.payload.amount ?? "")} ${
      String(job.payload.currency ?? "")
    }`,
    `Generado: ${new Date().toISOString()}`,
    `Identificador verificable: ${job.document_id}`,
  ];
  const stream = lines.map((line, index) =>
    `BT /F1 11 Tf 50 ${790 - index * 24} Td (${escapePdf(line)}) Tj ET`
  ).join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] " +
      "/Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let content = "%PDF-1.4\n";
  const offsets = [0];
  for (let index = 0; index < objects.length; index += 1) {
    offsets.push(new TextEncoder().encode(content).length);
    content += `${index + 1} 0 obj\n${objects[index]}\nendobj\n`;
  }
  const xref = new TextEncoder().encode(content).length;
  content += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  content += offsets.slice(1)
    .map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  content += `trailer << /Size ${objects.length + 1} /Root 1 0 R >>\n`;
  content += `startxref\n${xref}\n%%EOF`;
  return new TextEncoder().encode(content);
}

function renderDocument(job: DocumentJob) {
  if (job.kind !== "privacy_export") {
    return { bytes: renderPdf(job), contentType: "application/pdf" };
  }
  const content = JSON.stringify({
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    documentId: job.document_id,
    organizationId: job.organization_id,
    subjectData: job.payload,
  }, null, 2);
  return {
    bytes: new TextEncoder().encode(content),
    contentType: "application/json",
  };
}

async function sha256(bytes: Uint8Array) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)]
    .map((value) => value.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-secure-documents", requestId);
  if (unauthorized) return unauthorized;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `document-${crypto.randomUUID()}`;
  const expired = await supabase.rpc("claim_expired_secure_documents_v2", {
    requested_worker_id: workerId,
    batch_size: 50,
  });
  for (
    const item of (expired.data ?? []) as Array<{
      document_id: string;
      storage_path: string | null;
      lease_generation: number;
    }>
  ) {
    const removal = item.storage_path
      ? await supabase.storage.from("secure-documents").remove([
        item.storage_path,
      ])
      : { error: null };
    await supabase.rpc("complete_secure_document_expiry_v2", {
      requested_document_id: item.document_id,
      requested_worker_id: workerId,
      requested_lease_generation: item.lease_generation,
      succeeded: !removal.error,
      failure_reason: removal.error ? errorMessage(removal.error) : null,
    });
  }
  const { error: bucketError } = await supabase.storage.createBucket(
    "secure-documents",
    { public: false, fileSizeLimit: 20_000_000 },
  );
  if (bucketError && !/already exists|duplicate/iu.test(bucketError.message)) {
    return Response.json(
      { ok: false, requestId, error: "No se pudo preparar el almacén." },
      { status: 500 },
    );
  }
  const { error: bucketUpdateError } = await supabase.storage.updateBucket(
    "secure-documents",
    { public: false, fileSizeLimit: 20_000_000 },
  );
  if (bucketUpdateError) {
    return Response.json(
      { ok: false, requestId, error: "No se pudo asegurar el almacén." },
      { status: 500 },
    );
  }
  const { data, error } = await supabase.rpc("claim_secure_documents_v2", {
    requested_worker_id: workerId,
    batch_size: 10,
  });
  if (error) {
    return Response.json(
      { ok: false, requestId, error: errorMessage(error) },
      { status: 500 },
    );
  }
  let completed = 0;
  let failed = 0;
  for (const job of (data ?? []) as DocumentJob[]) {
    try {
      const output = renderDocument(job);
      const checksum = await sha256(output.bytes);
      const path = `${job.organization_id}/${job.document_id}/${
        job.lease_generation
      }-${job.file_name}`;
      const upload = await supabase.storage.from("secure-documents").upload(
        path,
        output.bytes,
        { contentType: output.contentType, upsert: false },
      );
      if (upload.error) throw upload.error;
      const completion = await supabase.rpc("complete_secure_document_v2", {
        requested_document_id: job.document_id,
        requested_worker_id: workerId,
        requested_lease_generation: job.lease_generation,
        succeeded: true,
        retryable: false,
        storage_path: path,
        checksum_sha256: checksum,
        content_length: output.bytes.byteLength,
        failure_reason: null,
      });
      if (completion.error || completion.data !== "ready") {
        await supabase.storage.from("secure-documents").remove([path]);
        throw completion.error ?? new Error("Finalización rechazada.");
      }
      const folder = `${job.organization_id}/${job.document_id}`;
      const previous = await supabase.storage.from("secure-documents")
        .list(folder);
      const obsolete = (previous.data ?? [])
        .filter((item) => `${folder}/${item.name}` !== path)
        .map((item) => `${folder}/${item.name}`);
      if (obsolete.length) {
        await supabase.storage.from("secure-documents").remove(obsolete);
      }
      completed += 1;
    } catch (cause) {
      failed += 1;
      await supabase.rpc("complete_secure_document_v2", {
        requested_document_id: job.document_id,
        requested_worker_id: workerId,
        requested_lease_generation: job.lease_generation,
        succeeded: false,
        retryable: true,
        storage_path: null,
        checksum_sha256: null,
        content_length: null,
        failure_reason: errorMessage(cause),
      });
      logEvent("error", "secure_document.generation_failed", {
        requestId,
        documentId: job.document_id,
        organizationId: job.organization_id,
        error: errorMessage(cause),
      });
    }
  }
  return Response.json({
    ok: true,
    requestId,
    claimed: (data ?? []).length,
    completed,
    failed,
  });
});
