import type { CurrentUser, RegionalSettings, TeamMember } from "../models";
import type { AuthIdentity } from "./IdentityGateway";

export interface OrganizationContext {
  organizationId?: string;
  user: CurrentUser;
  region: RegionalSettings;
  memberCount: number;
  teamMembers: TeamMember[];
  enabledCapabilities?: string[];
}

export interface OrganizationGateway {
  current(identity: AuthIdentity): Promise<OrganizationContext>;
}
