import { readFileSync } from "node:fs";
import YAML from "yaml";

type WorkflowStep = {
  name?: string;
  run?: string;
  uses?: string;
  if?: string;
  env?: Record<string, string>;
  with?: Record<string, string | number>;
};

type Workflow = {
  jobs?: Record<
    string,
    {
      "runs-on"?: string;
      "timeout-minutes"?: number;
      permissions?: Record<string, string>;
      steps?: WorkflowStep[];
    }
  >;
};

function fail(message: string): never {
  throw new Error(`CI provenance gate: ${message}`);
}

const workflow = YAML.parse(
  readFileSync(".github/workflows/architecture-gates.yml", "utf8"),
) as Workflow;
const frontend = workflow.jobs?.frontend;
if (!frontend) fail("falta el job frontend");
const appleMobile = workflow.jobs?.["apple-mobile"];
const androidMobile = workflow.jobs?.["android-mobile"];
if (
  !androidMobile ||
  androidMobile["runs-on"] !== "ubuntu-latest" ||
  androidMobile["timeout-minutes"] !== 30 ||
  androidMobile.permissions?.contents !== "read" ||
  (androidMobile.steps ?? []).findIndex(
    (step) =>
      step.run ===
      "gradle -p mobile/android :app:assembleDebug :app:lintDebug :app:pixel2api35DebugAndroidTest -Pandroid.testoptions.manageddevices.emulator.gpu=swiftshader_indirect",
  ) < 0
) {
  fail("falta el gate Android compilado con pruebas instrumentadas");
}
if (
  !appleMobile ||
  appleMobile["runs-on"] !== "macos-latest" ||
  appleMobile["timeout-minutes"] !== 10 ||
  appleMobile.permissions?.contents !== "read" ||
  (appleMobile.steps ?? []).findIndex(
    (step) =>
      step.run ===
      "swift run --disable-sandbox --package-path mobile/apple CobraClaroMobileSecurityVerification",
  ) < 0
) {
  fail("falta el gate Apple nativo compilado en macOS con permisos mínimos");
}
if (
  frontend.permissions?.contents !== "read" ||
  frontend.permissions?.["id-token"] !== "write" ||
  frontend.permissions?.attestations !== "write"
) {
  fail("los permisos OIDC mínimos no coinciden");
}

const steps = frontend.steps ?? [];
const attestAction =
  "actions/attest@f7c74d28b9d84cb8768d0b8ca14a4bac6ef463e6";
const uploadAction =
  "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02";
const buildIndex = steps.findIndex((step) => step.run === "npm run build");
const verifyIndex = steps.findIndex(
  (step) => step.run === "npm run test:release-artifact",
);
const attestIndex = steps.findIndex(
  (step) =>
    step.uses === attestAction && !step.with?.["sbom-path"],
);
const sbomVerifyIndex = steps.findIndex(
  (step) => step.run === "npm run test:sbom",
);
const dependencyPolicyIndex = steps.findIndex(
  (step) => step.run === "npm run test:dependency-policy",
);
const sbomAttestIndex = steps.findIndex(
  (step) =>
    step.uses === attestAction &&
    step.with?.["sbom-path"] === "dist/cobraclaro.cdx.json",
);
const uploadIndex = steps.findIndex(
  (step) => step.uses === uploadAction,
);
if (
  buildIndex < 0 ||
  sbomVerifyIndex <= buildIndex ||
  dependencyPolicyIndex <= sbomVerifyIndex ||
  verifyIndex <= buildIndex ||
  attestIndex <= dependencyPolicyIndex ||
  attestIndex <= verifyIndex ||
  sbomAttestIndex <= attestIndex ||
  uploadIndex <= sbomAttestIndex
) {
  fail(
    "el orden debe ser build, verificaciones, procedencia, SBOM y retención",
  );
}

const build = steps[buildIndex];
const verify = steps[verifyIndex];
const attest = steps[attestIndex];
const sbomAttest = steps[sbomAttestIndex];
const upload = steps[uploadIndex];
if (build.env?.VITE_RELEASE_ID !== "ci-${{ github.sha }}") {
  fail("el build no usa el SHA del commit como release ID");
}
if (verify.env?.EXPECTED_RELEASE_ID !== "ci-${{ github.sha }}") {
  fail("el gate no compara la release esperada");
}
if (attest.with?.["subject-path"] !== "dist/release-manifest.json") {
  fail("la atestación no firma el manifiesto content-addressed");
}
const trustedReleaseCondition =
  "github.event_name == 'push' || github.event_name == 'workflow_dispatch'";
if (
  attest.if !== trustedReleaseCondition ||
  sbomAttest.if !== trustedReleaseCondition ||
  upload.if !== trustedReleaseCondition
) {
  fail("PRs o schedules no deben publicar procedencia");
}
if (
  sbomAttest.with?.["subject-path"] !== "dist/release-manifest.json" ||
  sbomAttest.with?.["sbom-path"] !== "dist/cobraclaro.cdx.json"
) {
  fail("la atestación SBOM no está enlazada al manifiesto de release");
}
if (
  upload.with?.path !== "dist" ||
  upload.with?.["if-no-files-found"] !== "error" ||
  upload.with?.["retention-days"] !== 30
) {
  fail("la retención del dist atestiguado no coincide");
}

console.log(
  JSON.stringify({
    status: "passed",
    action: attest.uses,
    subject: attest.with["subject-path"],
    sbom: sbomAttest.with["sbom-path"],
    retentionDays: upload.with["retention-days"],
    appleMobileGate: true,
    androidMobileGate: true,
  }),
);
