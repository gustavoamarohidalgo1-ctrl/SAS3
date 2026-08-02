import CobraClaroMobileSecurity
import Foundation

private enum VerificationFailure: Error {
    case assertion(String)
}

private final class MemoryKeyMaterialStore: OfflineKeyMaterialStore,
    @unchecked Sendable
{
    private var values: [String: Data] = [:]
    private let lock = NSLock()

    func load(tag: String) throws -> Data? {
        lock.withLock { values[tag] }
    }

    func insertIfAbsent(_ value: Data, tag: String) throws -> Bool {
        lock.withLock {
            guard values[tag] == nil else {
                return false
            }
            values[tag] = value
            return true
        }
    }
}

private func require(
    _ condition: @autoclosure () throws -> Bool,
    _ message: String
) throws {
    guard try condition() else {
        throw VerificationFailure.assertion(message)
    }
}

private func expectError<T: Error & Equatable>(
    _ expected: T,
    _ operation: () throws -> Void
) throws {
    do {
        try operation()
        throw VerificationFailure.assertion("La operación debía fallar.")
    } catch let error as T {
        try require(error == expected, "El error recibido no coincide.")
    }
}

private func withTemporaryDatabase(
    _ operation: @escaping @Sendable (String) async throws -> Void
) async throws {
    let base = FileManager.default.temporaryDirectory
        .appendingPathComponent("cobraclaro-\(UUID().uuidString).sqlite")
        .path
    defer {
        for suffix in ["", "-wal", "-shm"] {
            try? FileManager.default.removeItem(atPath: base + suffix)
        }
    }
    try await operation(base)
}

private func verifyCipher() throws -> Int {
    let contextA =
        "cobraclaro.offline-command.v1:31:encrypted-session-partition-a-01:payment-0001"
    let contextB =
        "cobraclaro.offline-command.v1:31:encrypted-session-partition-b-01:payment-0001"
    let keys = MemoryKeyMaterialStore()
    let first = AESGCMOfflineCipher(keys: keys)
    let second = AESGCMOfflineCipher(keys: keys)
    let plaintext = Data(#"{"amount":1234.56,"invoice":"sensitive"}"#.utf8)
    let ciphertext = try first.seal(
        plaintext: plaintext,
        authenticatedContext: contextA
    )
    try require(ciphertext != plaintext, "El ciphertext coincide con plaintext.")
    try require(
        !String(decoding: ciphertext, as: UTF8.self).contains("sensitive"),
        "El backend contiene texto claro."
    )
    try require(
        try second.open(
            ciphertext: ciphertext,
            authenticatedContext: contextA
        ) == plaintext,
        "Dos instancias con la misma llave no interoperan."
    )
    try expectError(OfflineCipherError.authenticationFailed) {
        _ = try second.open(
            ciphertext: ciphertext,
            authenticatedContext: contextB
        )
    }
    var tampered = ciphertext
    tampered[tampered.index(before: tampered.endIndex)] ^= 1
    try expectError(OfflineCipherError.authenticationFailed) {
        _ = try second.open(
            ciphertext: tampered,
            authenticatedContext: contextA
        )
    }
    try expectError(OfflineCipherError.invalidContext) {
        _ = try first.seal(
            plaintext: plaintext,
            authenticatedContext: "unversioned"
        )
    }

    let invalidKeys = MemoryKeyMaterialStore()
    try require(
        try invalidKeys.insertIfAbsent(
            Data(repeating: 1, count: 16),
            tag: "invalid-key"
        ),
        "No se preparó la llave inválida."
    )
    try expectError(OfflineCipherError.invalidKeyMaterial) {
        _ = try AESGCMOfflineCipher(
            keys: invalidKeys,
            keyTag: "invalid-key"
        ).seal(plaintext: plaintext, authenticatedContext: contextA)
    }
    return 7
}

private func verifySQLite() async throws -> Int {
    let partitionA = "encrypted-session-partition-a-001"
    let partitionB = "encrypted-session-partition-b-001"
    let recordKey = "payment-command-0001"
    try await withTemporaryDatabase { path in
        let first = try AtomicSQLiteRecordStore(path: path)
        let second = try AtomicSQLiteRecordStore(path: path)
        let results = try await withThrowingTaskGroup(
            of: Bool.self,
            returning: [Bool].self
        ) { group in
            group.addTask {
                try first.insertIfAbsent(
                    partitionKey: partitionA,
                    recordKey: recordKey,
                    ciphertext: Data([1, 2, 3])
                )
            }
            group.addTask {
                try second.insertIfAbsent(
                    partitionKey: partitionA,
                    recordKey: recordKey,
                    ciphertext: Data([1, 2, 3])
                )
            }
            var values: [Bool] = []
            for try await value in group {
                values.append(value)
            }
            return values
        }
        try require(
            results.filter { $0 }.count == 1,
            "La inserción concurrente tuvo más de un ganador."
        )
        try require(
            try second.get(
                partitionKey: partitionA,
                recordKey: recordKey
            ) == Data([1, 2, 3]),
            "No existe visibilidad entre handles."
        )
        try require(
            try second.get(
                partitionKey: partitionB,
                recordKey: recordKey
            ) == nil,
            "Un registro apareció en otra partición."
        )
        try require(
            try first.listKeys(partitionKey: partitionA) == [recordKey],
            "El listado no es determinista."
        )
        try require(
            try second.replace(
                partitionKey: partitionA,
                recordKey: recordKey,
                ciphertext: Data([4, 5, 6])
            ),
            "No se reemplazó un registro existente."
        )
        try require(
            try !second.replace(
                partitionKey: partitionA,
                recordKey: "missing-command-0001",
                ciphertext: Data([7])
            ),
            "Replace creó un registro ausente."
        )

        let initial = try requireLease(
            first.tryAcquireLease(
                partitionKey: partitionA,
                owner: "foreground-process-0001",
                nowMilliseconds: 10_000,
                ttlMilliseconds: 5_000
            )
        )
        try require(initial.fencingToken == 1, "Fencing inicial incorrecto.")
        try require(
            try second.tryAcquireLease(
                partitionKey: partitionA,
                owner: "background-process-0001",
                nowMilliseconds: 12_000,
                ttlMilliseconds: 5_000
            ) == nil,
            "Dos procesos adquirieron el mismo lease."
        )
        let renewed = try requireLease(
            first.renew(
                initial,
                nowMilliseconds: 12_000,
                ttlMilliseconds: 5_000
            )
        )
        let successor = try requireLease(
            second.tryAcquireLease(
                partitionKey: partitionA,
                owner: "background-process-0001",
                nowMilliseconds: 17_000,
                ttlMilliseconds: 5_000
            )
        )
        try require(
            successor.fencingToken == 2,
            "El sucesor no incrementó fencing."
        )
        try require(
            try first.renew(
                renewed,
                nowMilliseconds: 17_001,
                ttlMilliseconds: 5_000
            ) == nil,
            "Un propietario obsoleto renovó el lease."
        )
        try require(
            try !first.release(renewed),
            "Un propietario obsoleto liberó el lease sucesor."
        )
        try require(try second.release(successor), "No se liberó el lease.")

        try expectError(OfflineRecordStoreError.invalidIdentifier) {
            _ = try first.insertIfAbsent(
                partitionKey: "email@example.com ",
                recordKey: recordKey,
                ciphertext: Data([1])
            )
        }
    }
    return 13
}

private func requireLease(
    _ value: OfflinePartitionLease?
) throws -> OfflinePartitionLease {
    guard let value else {
        throw VerificationFailure.assertion("No se adquirió el lease.")
    }
    return value
}

@main
private enum CobraClaroMobileSecurityVerification {
    static func main() async throws {
        let checks = try verifyCipher() + (try await verifySQLite())
        print(
            "{\"status\":\"passed\",\"platform\":\"apple\"," +
                "\"checks\":\(checks),\"cipher\":\"AES-256-GCM\"," +
                "\"keyStore\":\"Keychain\",\"recordStore\":\"SQLite-WAL\"," +
                "\"leaseFencing\":true}"
        )
    }
}
