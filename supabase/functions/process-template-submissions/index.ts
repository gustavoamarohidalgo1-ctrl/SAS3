import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { supabaseSecretKey } from "../_shared/supabase-keys.ts";
import { createConfiguredCredentialResolver } from
  "../_shared/provider-credential-resolver.ts";
import {
  isRetryableProviderStatus,
  normalizeProviderTemplateStatus,
  templateRetryDelayMs,
} from "../_shared/commercial-worker-policy.ts";
import { errorMessage, logEvent } from "../_shared/observability.ts";
import { requireWorkerSecret } from "../_shared/require-auth.ts";

interface TemplateSubmission {
  template_id: string;
  organization_id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  lease_generation: number;
  submission_attempts: number;
}
interface TemplateReview {
  template_id: string;
  organization_id: string;
  provider_external_id: string;
}

class ProviderRequestError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
  ) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

const resolveCredential = createConfiguredCredentialResolver({
  integrationKind: "message-template",
  legacyEnvironmentName: "MESSAGE_TEMPLATE_PROVIDER_CREDENTIALS",
  legacyLabel: "de plantillas",
  environment: (name) => {
    const value = Deno.env.get(name);
    if (name !== "MESSAGE_TEMPLATE_PROVIDER_CREDENTIALS" || !value) {
      return value;
    }
    const parsed = JSON.parse(value) as Record<string, Record<string, unknown>>;
    return JSON.stringify(Object.fromEntries(
      Object.entries(parsed).map(([organizationId, credential]) => [
        organizationId,
        {
          ...credential,
          providerKey: credential.providerKey ?? credential.accountId,
        },
      ]),
    ));
  },
});

function endpoint(
  credential: Awaited<ReturnType<typeof resolveCredential>>,
  suffix: string,
) {
  const url = new URL(suffix, credential.baseUrl);
  if (url.protocol !== "https:") {
    throw new Error("El proveedor de plantillas debe usar HTTPS.");
  }
  return url;
}

async function providerRequest(
  credential: Awaited<ReturnType<typeof resolveCredential>>,
  suffix: string,
  init?: RequestInit,
) {
  const response = await fetch(endpoint(credential, suffix), {
    ...init,
    headers: {
      Authorization: `Bearer ${credential.token}`,
      "Content-Type": "application/json",
      ...init?.headers,
    },
    signal: AbortSignal.timeout(30_000),
  });
  const body = await response.json().catch(() => ({})) as {
    id?: unknown;
    status?: unknown;
    error?: { message?: string };
  };
  if (!response.ok) {
    throw new ProviderRequestError(
      body.error?.message ?? `Proveedor respondió ${response.status}.`,
      isRetryableProviderStatus(response.status),
    );
  }
  return body;
}

Deno.serve(async (request) => {
  const requestId = request.headers.get("x-request-id") ?? crypto.randomUUID();
  const unauthorized = requireWorkerSecret(request, "process-template-submissions", requestId);
  if (unauthorized) return unauthorized;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!,
    supabaseSecretKey(),
  );
  const workerId = `template-${crypto.randomUUID()}`;
  const claimed = await supabase.rpc("claim_message_template_submissions_v2", {
    requested_worker_id: workerId,
    batch_size: 10,
  });
  if (claimed.error) {
    return Response.json(
      { ok: false, requestId, error: errorMessage(claimed.error) },
      { status: 500 },
    );
  }
  let processed = 0;
  let failed = 0;
  for (const template of (claimed.data ?? []) as TemplateSubmission[]) {
    try {
      const credential = await resolveCredential(template.organization_id);
      const result = await providerRequest(credential, "/v1/templates", {
        method: "POST",
        body: JSON.stringify({
          accountId: credential.providerKey,
          name: template.name,
          language: template.language,
          category: template.category,
          body: template.body,
        }),
      });
      if (typeof result.id !== "string") {
        throw new Error("El proveedor no devolvió identificador.");
      }
      await supabase.rpc("complete_message_template_submission_v2", {
        requested_template_id: template.template_id,
        requested_worker_id: workerId,
        requested_lease_generation: template.lease_generation,
        provider_status: normalizeProviderTemplateStatus(result.status),
        provider_external_id: result.id,
        failure_reason: null,
        retry_at: null,
      });
      processed += 1;
    } catch (cause) {
      failed += 1;
      const exhausted = template.submission_attempts >= 5;
      const providerRejected =
        cause instanceof ProviderRequestError && !cause.retryable;
      const retryAt = new Date(
        Date.now() + templateRetryDelayMs(template.submission_attempts),
      ).toISOString();
      await supabase.rpc("complete_message_template_submission_v2", {
        requested_template_id: template.template_id,
        requested_worker_id: workerId,
        requested_lease_generation: template.lease_generation,
        provider_status: providerRejected
          ? "provider_rejected"
          : exhausted ? "dead_letter" : "retry_scheduled",
        provider_external_id: null,
        failure_reason: errorMessage(cause),
        retry_at: providerRejected || exhausted ? null : retryAt,
      });
      logEvent("error", "message_template.submission_failed", {
        requestId,
        organizationId: template.organization_id,
        templateId: template.template_id,
        error: errorMessage(cause),
      });
    }
  }
  const reviews = await supabase.rpc("pending_message_template_reviews", {
    result_limit: 25,
  });
  for (const review of (reviews.data ?? []) as TemplateReview[]) {
    try {
      const credential = await resolveCredential(review.organization_id);
      const result = await providerRequest(
        credential,
        `/v1/templates/${encodeURIComponent(review.provider_external_id)}`,
      );
      const status = normalizeProviderTemplateStatus(result.status);
      if (status !== "pending_provider") {
        await supabase.rpc("complete_message_template_review", {
          requested_template_id: review.template_id,
          requested_provider_external_id: review.provider_external_id,
          provider_status: status,
          failure_reason: status === "provider_rejected"
            ? "Rechazada por el proveedor." : null,
        });
      }
    } catch (cause) {
      if (cause instanceof ProviderRequestError && !cause.retryable) {
        await supabase.rpc("complete_message_template_review", {
          requested_template_id: review.template_id,
          requested_provider_external_id: review.provider_external_id,
          provider_status: "provider_rejected",
          failure_reason: errorMessage(cause),
        });
      }
      logEvent("error", "message_template.review_sync_failed", {
        requestId,
        organizationId: review.organization_id,
        templateId: review.template_id,
        error: errorMessage(cause),
      });
    }
  }
  return Response.json({
    ok: true,
    requestId,
    claimed: (claimed.data ?? []).length,
    processed,
    failed,
    reviews: (reviews.data ?? []).length,
  });
});
