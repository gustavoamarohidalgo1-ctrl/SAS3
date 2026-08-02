export type CommandRpcError = {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
};

export type CommandErrorResponse = {
  status: number;
  code: string;
  message: string;
};

const stableDomainErrors: Record<string, CommandErrorResponse> = {
  CCMFA: {
    status: 403,
    code: "mfa_required",
    message: "Verifica el segundo factor antes de continuar.",
  },
  CCFOR: {
    status: 403,
    code: "forbidden",
    message: "El rol no autoriza este comando.",
  },
  CC404: {
    status: 404,
    code: "resource_not_found",
    message: "El recurso no existe o no está disponible.",
  },
  CCIDM: {
    status: 409,
    code: "idempotency_conflict",
    message: "Idempotency-Key ya fue utilizada con otro comando.",
  },
  CCVAL: {
    status: 422,
    code: "command_rejected",
    message: "El comando no cumple las reglas financieras.",
  },
};

export function commandApiCorsHeaders(
  origin: string | null,
  configuredOrigin: string | undefined,
): Record<string, string> {
  if (!origin || !configuredOrigin || origin !== configuredOrigin) return {};
  return { "Access-Control-Allow-Origin": origin, Vary: "Origin" };
}

export function classifyCommandRpcError(
  error: CommandRpcError,
): CommandErrorResponse {
  const stable = error.code ? stableDomainErrors[error.code] : undefined;
  if (stable) return stable;

  // Compatibilidad transitoria con RPCs anteriores a los SQLSTATE CCxxx.
  // Los nuevos comandos deben emitir uno de los códigos estables anteriores.
  const message = error.message ?? "";
  if (error.code === "42501" && /MFA/iu.test(message)) {
    return {
      status: 403,
      code: "mfa_required",
      message: "Verifica el segundo factor antes de continuar.",
    };
  }
  if (/^El rol|^Solo administradores/iu.test(message)) {
    return {
      status: 403,
      code: "forbidden",
      message: "El rol no autoriza este comando.",
    };
  }
  if (/no pertenece|no existe|no admite/iu.test(message)) {
    return {
      status: 404,
      code: "resource_not_found",
      message: "El recurso no existe o no está disponible.",
    };
  }
  if (/clave idempotente fue usada/iu.test(message)) {
    return {
      status: 409,
      code: "idempotency_conflict",
      message: "Idempotency-Key ya fue utilizada con otro comando.",
    };
  }
  if (["P0001", "23503", "23514"].includes(error.code ?? "")) {
    return {
      status: 422,
      code: "command_rejected",
      message: "El comando no cumple las reglas financieras.",
    };
  }
  return {
    status: 500,
    code: "command_failed",
    message: "El comando no se completó.",
  };
}
