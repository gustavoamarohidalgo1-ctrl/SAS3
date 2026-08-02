#!/usr/bin/env bash
set -euo pipefail

bundle_directory="$(mktemp -d /tmp/cobraclaro-edge-bundles.XXXXXX)"

cleanup() {
  case "$bundle_directory" in
    /tmp/cobraclaro-edge-bundles.*)
      rm -rf "$bundle_directory"
      ;;
  esac
}
trap cleanup EXIT

bundle_count=0
for entry in supabase/functions/*/index.ts; do
  function_name="$(basename "$(dirname "$entry")")"
  npx esbuild "$entry" \
    --bundle \
    --platform=neutral \
    '--external:jsr:*' \
    --outfile="$bundle_directory/$function_name.js" \
    >/dev/null
  bundle_count="$((bundle_count + 1))"
done

if [ "$bundle_count" -lt 1 ]; then
  printf 'No se encontraron Edge Functions para validar.\n' >&2
  exit 1
fi

if rg -q 'graph\.facebook|META_WHATSAPP_TOKEN|fetch\(' \
  supabase/functions/process-messages/index.ts; then
  printf 'process-messages no puede depender directamente de un proveedor HTTP.\n' >&2
  exit 1
fi
if ! rg -q 'sendTemplateMessage' \
  supabase/functions/process-messages/index.ts; then
  printf 'process-messages debe usar el puerto de mensajería.\n' >&2
  exit 1
fi
if rg -q 'SUPABASE_SERVICE_ROLE_KEY|supabaseSecretKey' \
  supabase/functions/command-api-v1/index.ts; then
  printf 'command-api-v1 no puede usar service role.\n' >&2
  exit 1
fi
for command_guard in \
  'requireUserJwt' 'supabasePublishableKey' 'Idempotency-Key' \
  'parseCommandApiRequest'; do
  if ! rg -q "$command_guard" supabase/functions/command-api-v1/index.ts; then
    printf 'command-api-v1 no aplica el control %s.\n' "$command_guard" >&2
    exit 1
  fi
done
if ! rg -q 'SUPABASE_ANON_KEY' \
  supabase/functions/_shared/supabase-keys.ts; then
  printf 'El resolvedor de claves no conserva el fallback publishable esperado.\n' >&2
  exit 1
fi
provisioning_function="supabase/functions/provision-organization/index.ts"
for provisioning_guard in \
  'PROVISIONING_SHARED_SECRET' \
  'PROVISIONING_REGIONAL_PROJECTS' \
  'requireSharedSecret(' \
  'parseProvisioningBody' \
  'routeOrganizationProvisioning'; do
  if ! rg -Fq "$provisioning_guard" "$provisioning_function"; then
    printf 'provision-organization no aplica %s.\n' "$provisioning_guard" >&2
    exit 1
  fi
done
if rg -q 'requested_data_region|requested_currency|requested_timezone' \
  "$provisioning_function"; then
  printf 'provision-organization no puede aceptar selectores regionales.\n' >&2
  exit 1
fi
provider_adapters="$(
  rg -c '^  "[a-z][a-z0-9_-]+": \{' \
    supabase/functions/_shared/messaging-providers.ts
)"
if [ "$provider_adapters" -lt 2 ]; then
  printf 'La mensajería debe conservar al menos dos adaptadores verificables.\n' >&2
  exit 1
fi
for boundary in bank tax; do
  worker="supabase/functions/process-${boundary}-sync/index.ts"
  provider="supabase/functions/_shared/${boundary}-providers.ts"
  if rg -q 'fetch\(|PROVIDER_CREDENTIALS|Authorization' "$worker"; then
    printf 'process-%s-sync no puede acoplarse a transporte o secretos.\n' \
      "$boundary" >&2
    exit 1
  fi
  if ! rg -q 'createExternalProviderFetcher' "$provider"; then
    printf 'El proveedor %s debe usar el runtime externo común.\n' \
      "$boundary" >&2
    exit 1
  fi
  if ! rg -q 'createConfiguredCredentialResolver' "$provider"; then
    printf 'El proveedor %s debe usar el resolvedor de secretos configurable.\n' \
      "$boundary" >&2
    exit 1
  fi
done
credential_resolver="supabase/functions/_shared/provider-credential-resolver.ts"
for credential_guard in \
  'PROVIDER_CREDENTIAL_BROKER_URL' \
  'PROVIDER_CREDENTIAL_BROKER_TOKEN' \
  'COBRACLARO_DATA_REGION' \
  'createCredentialBrokerResolver' \
  'brokerResolver(organizationId)'; do
  if ! rg -Fq "$credential_guard" "$credential_resolver"; then
    printf 'El resolvedor de secretos no aplica %s.\n' "$credential_guard" >&2
    exit 1
  fi
done
bank_adapters="$(
  rg -c '^  "bank-[a-z0-9-]+-v[1-9][0-9]*": \{' \
    supabase/functions/_shared/bank-providers.ts
)"
tax_adapters="$(
  rg -c '^  "tax-[a-z0-9-]+-v[1-9][0-9]*": \{' \
    supabase/functions/_shared/tax-providers.ts
)"
if [ "$bank_adapters" -lt 2 ] || [ "$tax_adapters" -lt 5 ]; then
  printf 'Los catálogos bancario y tributario perdieron cobertura regional.\n' >&2
  exit 1
fi

printf \
  '{"status":"passed","edgeFunctions":%s,"messagingAdapters":%s,"bankAdapters":%s,"taxAdapters":%s,"workerProviderCoupling":0,"regionalProvisioningSelectorCoupling":0}\n' \
  "$bundle_count" "$provider_adapters" "$bank_adapters" "$tax_adapters"
