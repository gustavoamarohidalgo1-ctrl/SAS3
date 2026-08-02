import type { ApplicationError } from "../../domain/errors/ApplicationError";
import type { ViewName } from "../view";

export type OperationFailureDetail = {
  capability: ViewName;
  code: ApplicationError["code"];
  operationId: string;
  retriable: boolean;
};

export function emitOperationFailure(
  detail: OperationFailureDetail,
  target: EventTarget = window,
) {
  target.dispatchEvent(
    new CustomEvent<OperationFailureDetail>(
      "cobraclaro:operation-failure",
      { detail },
    ),
  );
}
