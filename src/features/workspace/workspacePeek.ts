export type PeekKind = "client" | "invoice" | "order" | "dispute";
export interface PeekRequest { kind: PeekKind; id: string; }
export const workspacePeekEvent = "cobraclaro:open-peek";

export function openWorkspacePeek(request: PeekRequest) {
  window.dispatchEvent(new CustomEvent(workspacePeekEvent, { detail: request }));
}
