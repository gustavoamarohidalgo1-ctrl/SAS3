import { validatePilotConfiguration } from "./pilot-configuration";

const requireWhatsApp = process.argv.includes("--require-whatsapp");
const issues = validatePilotConfiguration(process.env, { requireWhatsApp });

if (issues.length) {
  console.error(
    JSON.stringify(
      {
        status: "failed",
        scope: requireWhatsApp ? "pilot+whatsapp" : "pilot",
        issues,
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
} else {
  console.log(
    JSON.stringify({
      status: "passed",
      scope: requireWhatsApp ? "pilot+whatsapp" : "pilot",
    }),
  );
}
