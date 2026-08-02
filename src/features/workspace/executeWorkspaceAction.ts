import type { Dispatch, SetStateAction } from "react";
import type { ViewName } from "../../app/view";
import { emitOperationFailure } from "../../app/telemetry/operationTelemetry";
import {
  applicationErrorPresentation,
  toApplicationError,
} from "../../domain/errors/ApplicationError";

export async function executeWorkspaceAction(
  action: () => Promise<void>,
  onSuccess: () => void,
  view: ViewName,
  setToast: Dispatch<SetStateAction<string | undefined>>,
) {
  try {
    await action();
    onSuccess();
  } catch (cause) {
    const error = toApplicationError(cause);
    const presentation = applicationErrorPresentation(error);
    emitOperationFailure({
      capability: view,
      code: error.code,
      operationId: error.operationId,
      retriable: error.retriable,
    });
    setToast(`${presentation.message} Ref. ${presentation.reference}`);
  }
}
