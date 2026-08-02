import type { CobraClaroRepository } from "../../domain/contracts/CobraClaroRepository";
import { LocalStorageRepository } from "./LocalStorageRepository";

let repository: CobraClaroRepository | undefined;

export function getCobraClaroRepository(): CobraClaroRepository {
  if (!repository) {
    repository = new LocalStorageRepository(window.localStorage);
  }
  return repository;
}

export function setCobraClaroRepository(next: CobraClaroRepository) {
  repository = next;
}
