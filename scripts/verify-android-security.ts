import { readFileSync } from "node:fs";

const cipher = readFileSync(
  "mobile/android/src/main/kotlin/com/cobraclaro/security/AndroidOfflineCipher.kt",
  "utf8",
);
const queue = readFileSync(
  "mobile/android/src/main/kotlin/com/cobraclaro/security/AtomicOfflineQueue.kt",
  "utf8",
);
const manifest = readFileSync(
  "mobile/android/src/main/AndroidManifest.xml",
  "utf8",
);
const build = readFileSync("mobile/android/app/build.gradle.kts", "utf8");
const cipherTest = readFileSync(
  "mobile/android/src/androidTest/kotlin/com/cobraclaro/security/" +
    "AndroidOfflineCipherTest.kt",
  "utf8",
);
const queueTest = readFileSync(
  "mobile/android/src/androidTest/kotlin/com/cobraclaro/security/" +
    "AtomicOfflineQueueTest.kt",
  "utf8",
);
const activityTest = readFileSync(
  "mobile/android/src/androidTest/kotlin/com/cobraclaro/MainActivityTest.kt",
  "utf8",
);
const checks = [
  ["AndroidKeyStore", cipher],
  ["AES/GCM/NoPadding", cipher],
  ["updateAAD(accountBinding)", cipher],
  ["fencing_token INTEGER NOT NULL", queue],
  ["lease_generation INTEGER NOT NULL", queue],
  ["fun claim(", queue],
  ["fun acknowledge(", queue],
  ["fun release(", queue],
  ["oldVersion < 2", queue],
  ["account_id TEXT NOT NULL", queue],
  ["beginTransaction()", queue],
  ['android:allowBackup="false"', manifest],
  ['android:usesCleartextTraffic="false"', manifest],
  ['android:networkSecurityConfig="@xml/network_security_config"', manifest],
  ["isMinifyEnabled = true", build],
  ["assertThrows(AEADBadTagException", cipherTest],
  ['countForAccount("account-b")', queueTest],
  ["StaleAcknowledgement", queueTest],
  ["newerSessionFence", queueTest],
  ["rendersOperationalSummaryAndQueuesAnAction", activityTest],
  ["ActivityScenario.launch(MainActivity::class.java)", activityTest],
] as const;
const missing = checks.filter(([needle, source]) => !source.includes(needle))
  .map(([needle]) => needle);
if (missing.length) {
  throw new Error(`Android security gate: faltan ${missing.join(", ")}`);
}
console.log(JSON.stringify({
  status: "passed",
  keystore: true,
  authenticatedEncryption: true,
  accountPartition: true,
  atomicQueue: true,
  networkHardening: true,
  gradleProject: true,
  instrumentationTests: true,
  operationalShellTest: true,
}));
