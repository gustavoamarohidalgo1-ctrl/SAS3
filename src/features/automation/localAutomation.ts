import type { CollectionRule } from "../../domain/models";

export const initialLocalStrategies: CollectionRule[] = [
  {
    id: "s1",
    name: "Aviso preventivo",
    offsetDays: -3,
    channel: "whatsapp",
    active: true,
    requireHumanApproval: false,
    createdAt: "2026-07-27T00:00:00.000Z",
  },
  {
    id: "s2",
    name: "Día de vencimiento",
    offsetDays: 0,
    channel: "whatsapp",
    active: true,
    requireHumanApproval: false,
    createdAt: "2026-07-27T00:00:00.000Z",
  },
  {
    id: "s3",
    name: "Escalar a llamada",
    offsetDays: 15,
    channel: "task",
    active: true,
    requireHumanApproval: true,
    createdAt: "2026-07-27T00:00:00.000Z",
  },
];

export function collectionChannelLabel(channel: CollectionRule["channel"]) {
  return channel === "whatsapp"
    ? "WhatsApp"
    : channel === "email"
      ? "Correo"
      : "Tarea humana";
}
