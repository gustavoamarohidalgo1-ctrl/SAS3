import type { SupabaseClient } from "@supabase/supabase-js";
import type { AuthIdentity } from "../../domain/contracts/IdentityGateway";
import type {
  OrganizationContext,
  OrganizationGateway,
} from "../../domain/contracts/OrganizationGateway";
import type { DataRegion, MemberRole } from "../../domain/models";
import { createRegionalSettings } from "../../domain/region";

export class SupabaseOrganizationGateway implements OrganizationGateway {
  constructor(
    private readonly client: SupabaseClient,
    private readonly deploymentDataRegion?: DataRegion,
  ) {}

  async current(identity: AuthIdentity): Promise<OrganizationContext> {
    const acceptance = await this.client.rpc("accept_organization_invitation");
    if (
      acceptance.error &&
      !acceptance.error.message.includes("invitación vigente")
    ) {
      throw acceptance.error;
    }
    const [profile, organization] = await Promise.all([
      this.client
        .from("profiles")
        .select("id, organization_id, full_name, role")
        .eq("id", identity.id)
        .single(),
      this.client
        .from("organizations")
        .select(
          "id, name, currency, country_code, timezone, data_region, retention_days",
        )
        .single(),
    ]);
    const failure = profile.error ?? organization.error;
    if (failure) throw failure;
    if (!profile.data || !organization.data) {
      throw new Error("La cuenta no tiene una organización configurada.");
    }
    const [countryPack, members, capabilities] = await Promise.all([
      this.client
        .from("country_packs")
        .select("tax_id_label, default_locale, tax_provider")
        .eq("country_code", organization.data.country_code)
        .single(),
      this.client
        .from("profiles")
        .select("id, full_name, role, created_at")
        .order("full_name"),
      this.client.rpc("organization_capabilities_v1"),
    ]);
    if (countryPack.error || !countryPack.data) {
      throw countryPack.error ?? new Error("Falta el paquete regional.");
    }
    if (members.error || !members.data) {
      throw members.error ?? new Error("No se pudo contar el equipo.");
    }
    if (
      capabilities.error ||
      !Array.isArray(capabilities.data) ||
      !capabilities.data.every((value) => typeof value === "string")
    ) {
      throw capabilities.error ?? new Error(
        "No se pudieron resolver las capacidades.",
      );
    }
    const region = createRegionalSettings({
      countryCode: organization.data.country_code,
      currency: organization.data.currency,
      timezone: organization.data.timezone,
      dataRegion: organization.data.data_region,
      retentionDays: organization.data.retention_days,
      taxIdLabel: countryPack.data.tax_id_label,
      locale: countryPack.data.default_locale,
      taxProvider: countryPack.data.tax_provider,
    });
    if (
      this.deploymentDataRegion &&
      region.dataRegion !== this.deploymentDataRegion
    ) {
      throw new Error(
        "La organización no pertenece a la región de este despliegue.",
      );
    }
    return {
      organizationId: organization.data.id,
      user: {
        id: identity.id,
        name: profile.data.full_name,
        email: identity.email,
        role: profile.data.role as MemberRole,
        organizationName: organization.data.name,
      },
      region,
      memberCount: members.data.length,
      teamMembers: members.data.map((member) => ({
        id: member.id,
        name: member.full_name,
        role: member.role,
        createdAt: member.created_at,
      })),
      enabledCapabilities: capabilities.data,
    };
  }
}
