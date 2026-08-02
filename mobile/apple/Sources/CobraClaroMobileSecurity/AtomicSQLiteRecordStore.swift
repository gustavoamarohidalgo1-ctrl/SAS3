import Foundation
import SQLite3

public enum OfflineRecordStoreError: Error, Equatable {
    case invalidIdentifier
    case invalidLease
    case sqlite(code: Int32, message: String)
}

public struct OfflinePartitionLease: Equatable, Sendable {
    public let partitionKey: String
    public let owner: String
    public let fencingToken: Int64
    public let expiresAtMilliseconds: Int64
}

public final class AtomicSQLiteRecordStore: @unchecked Sendable {
    private let database: OpaquePointer
    private let lock = NSRecursiveLock()

    public init(path: String) throws {
        var handle: OpaquePointer?
        let flags = SQLITE_OPEN_CREATE | SQLITE_OPEN_READWRITE |
            SQLITE_OPEN_FULLMUTEX
        let status = sqlite3_open_v2(path, &handle, flags, nil)
        guard status == SQLITE_OK, let handle else {
            if let handle {
                sqlite3_close(handle)
            }
            throw OfflineRecordStoreError.sqlite(
                code: status,
                message: "No fue posible abrir SQLite."
            )
        }
        database = handle
        do {
            try execute("PRAGMA journal_mode=WAL")
            try execute("PRAGMA synchronous=FULL")
            try execute("PRAGMA foreign_keys=ON")
            try execute("PRAGMA busy_timeout=5000")
            try execute(
                """
                CREATE TABLE IF NOT EXISTS encrypted_offline_records (
                  partition_key TEXT NOT NULL,
                  record_key TEXT NOT NULL,
                  ciphertext BLOB NOT NULL,
                  PRIMARY KEY (partition_key, record_key)
                ) WITHOUT ROWID
                """
            )
            try execute(
                """
                CREATE TABLE IF NOT EXISTS offline_flush_leases (
                  partition_key TEXT PRIMARY KEY,
                  owner TEXT NOT NULL,
                  fencing_token INTEGER NOT NULL,
                  expires_at_ms INTEGER NOT NULL
                ) WITHOUT ROWID
                """
            )
        } catch {
            sqlite3_close(handle)
            throw error
        }
    }

    deinit {
        sqlite3_close(database)
    }

    public func get(partitionKey: String, recordKey: String) throws -> Data? {
        let partition = try identifier(partitionKey)
        let key = try identifier(recordKey)
        return try queryOne(
            """
            SELECT ciphertext
            FROM encrypted_offline_records
            WHERE partition_key = ? AND record_key = ?
            """,
            bindings: [.text(partition), .text(key)]
        ) { statement in
            guard
                let bytes = sqlite3_column_blob(statement, 0)
            else {
                return Data()
            }
            return Data(
                bytes: bytes,
                count: Int(sqlite3_column_bytes(statement, 0))
            )
        }
    }

    public func listKeys(partitionKey: String) throws -> [String] {
        let partition = try identifier(partitionKey)
        return try query(
            """
            SELECT record_key
            FROM encrypted_offline_records
            WHERE partition_key = ?
            ORDER BY record_key
            """,
            bindings: [.text(partition)]
        ) { statement in
            String(cString: sqlite3_column_text(statement, 0))
        }
    }

    public func insertIfAbsent(
        partitionKey: String,
        recordKey: String,
        ciphertext: Data
    ) throws -> Bool {
        let partition = try identifier(partitionKey)
        let key = try identifier(recordKey)
        guard !ciphertext.isEmpty else {
            throw OfflineRecordStoreError.invalidIdentifier
        }
        return try mutate(
            """
            INSERT OR IGNORE INTO encrypted_offline_records
              (partition_key, record_key, ciphertext)
            VALUES (?, ?, ?)
            """,
            bindings: [.text(partition), .text(key), .blob(ciphertext)]
        )
    }

    public func replace(
        partitionKey: String,
        recordKey: String,
        ciphertext: Data
    ) throws -> Bool {
        let partition = try identifier(partitionKey)
        let key = try identifier(recordKey)
        guard !ciphertext.isEmpty else {
            throw OfflineRecordStoreError.invalidIdentifier
        }
        return try mutate(
            """
            UPDATE encrypted_offline_records
            SET ciphertext = ?
            WHERE partition_key = ? AND record_key = ?
            """,
            bindings: [.blob(ciphertext), .text(partition), .text(key)]
        )
    }

    public func remove(partitionKey: String, recordKey: String) throws {
        _ = try mutate(
            """
            DELETE FROM encrypted_offline_records
            WHERE partition_key = ? AND record_key = ?
            """,
            bindings: [
                .text(try identifier(partitionKey)),
                .text(try identifier(recordKey)),
            ]
        )
    }

    public func tryAcquireLease(
        partitionKey: String,
        owner: String,
        nowMilliseconds: Int64,
        ttlMilliseconds: Int64
    ) throws -> OfflinePartitionLease? {
        let partition = try identifier(partitionKey)
        let leaseOwner = try identifier(owner)
        guard nowMilliseconds >= 0, ttlMilliseconds >= 1_000,
              ttlMilliseconds <= 120_000
        else {
            throw OfflineRecordStoreError.invalidLease
        }
        return try transaction {
            try execute(
                """
                INSERT INTO offline_flush_leases
                  (partition_key, owner, fencing_token, expires_at_ms)
                VALUES (?, ?, 1, ?)
                ON CONFLICT(partition_key) DO UPDATE SET
                  owner = excluded.owner,
                  fencing_token = offline_flush_leases.fencing_token + 1,
                  expires_at_ms = excluded.expires_at_ms
                WHERE offline_flush_leases.expires_at_ms <= ?
                """,
                bindings: [
                    .text(partition),
                    .text(leaseOwner),
                    .integer(try adding(nowMilliseconds, ttlMilliseconds)),
                    .integer(nowMilliseconds),
                ]
            )
            guard sqlite3_changes(database) == 1 else {
                return nil
            }
            return try selectedLease(partitionKey: partition, owner: leaseOwner)
        }
    }

    public func renew(
        _ lease: OfflinePartitionLease,
        nowMilliseconds: Int64,
        ttlMilliseconds: Int64
    ) throws -> OfflinePartitionLease? {
        guard nowMilliseconds >= 0, ttlMilliseconds >= 1_000,
              ttlMilliseconds <= 120_000
        else {
            throw OfflineRecordStoreError.invalidLease
        }
        let expires = try adding(nowMilliseconds, ttlMilliseconds)
        let changed = try mutate(
            """
            UPDATE offline_flush_leases
            SET expires_at_ms = ?
            WHERE partition_key = ?
              AND owner = ?
              AND fencing_token = ?
              AND expires_at_ms > ?
            """,
            bindings: [
                .integer(expires),
                .text(try identifier(lease.partitionKey)),
                .text(try identifier(lease.owner)),
                .integer(lease.fencingToken),
                .integer(nowMilliseconds),
            ]
        )
        return changed
            ? OfflinePartitionLease(
                partitionKey: lease.partitionKey,
                owner: lease.owner,
                fencingToken: lease.fencingToken,
                expiresAtMilliseconds: expires
            )
            : nil
    }

    public func release(_ lease: OfflinePartitionLease) throws -> Bool {
        try mutate(
            """
            DELETE FROM offline_flush_leases
            WHERE partition_key = ? AND owner = ? AND fencing_token = ?
            """,
            bindings: [
                .text(try identifier(lease.partitionKey)),
                .text(try identifier(lease.owner)),
                .integer(lease.fencingToken),
            ]
        )
    }

    private func selectedLease(
        partitionKey: String,
        owner: String
    ) throws -> OfflinePartitionLease? {
        try queryOne(
            """
            SELECT fencing_token, expires_at_ms
            FROM offline_flush_leases
            WHERE partition_key = ? AND owner = ?
            """,
            bindings: [.text(partitionKey), .text(owner)]
        ) { statement in
            OfflinePartitionLease(
                partitionKey: partitionKey,
                owner: owner,
                fencingToken: sqlite3_column_int64(statement, 0),
                expiresAtMilliseconds: sqlite3_column_int64(statement, 1)
            )
        }
    }

    private func identifier(_ value: String) throws -> String {
        guard
            value == value.trimmingCharacters(in: .whitespacesAndNewlines),
            value.utf8.count >= 8,
            value.utf8.count <= 128,
            value.range(
                of: #"^[A-Za-z0-9][A-Za-z0-9._:-]*$"#,
                options: .regularExpression
            ) != nil
        else {
            throw OfflineRecordStoreError.invalidIdentifier
        }
        return value
    }

    private func adding(_ left: Int64, _ right: Int64) throws -> Int64 {
        let (value, overflow) = left.addingReportingOverflow(right)
        guard !overflow else {
            throw OfflineRecordStoreError.invalidLease
        }
        return value
    }

    private enum Binding {
        case text(String)
        case blob(Data)
        case integer(Int64)
    }

    private func execute(
        _ sql: String,
        bindings: [Binding] = []
    ) throws {
        try lock.withLock {
            var statement: OpaquePointer?
            try check(sqlite3_prepare_v2(database, sql, -1, &statement, nil))
            guard let statement else {
                throw sqliteError(SQLITE_INTERNAL)
            }
            defer { sqlite3_finalize(statement) }
            try bind(bindings, to: statement)
            try check(sqlite3_step(statement), allowed: [SQLITE_DONE, SQLITE_ROW])
        }
    }

    private func mutate(
        _ sql: String,
        bindings: [Binding]
    ) throws -> Bool {
        try lock.withLock {
            try execute(sql, bindings: bindings)
            return sqlite3_changes(database) == 1
        }
    }

    private func query<T>(
        _ sql: String,
        bindings: [Binding],
        transform: (OpaquePointer) throws -> T
    ) throws -> [T] {
        try lock.withLock {
            var statement: OpaquePointer?
            try check(sqlite3_prepare_v2(database, sql, -1, &statement, nil))
            guard let statement else {
                throw sqliteError(SQLITE_INTERNAL)
            }
            defer { sqlite3_finalize(statement) }
            try bind(bindings, to: statement)
            var values: [T] = []
            while true {
                let status = sqlite3_step(statement)
                if status == SQLITE_DONE {
                    return values
                }
                try check(status, allowed: [SQLITE_ROW])
                values.append(try transform(statement))
            }
        }
    }

    private func queryOne<T>(
        _ sql: String,
        bindings: [Binding],
        transform: (OpaquePointer) throws -> T
    ) throws -> T? {
        try query(sql, bindings: bindings, transform: transform).first
    }

    private func transaction<T>(_ operation: () throws -> T) throws -> T {
        try lock.withLock {
            try execute("BEGIN IMMEDIATE")
            do {
                let value = try operation()
                try execute("COMMIT")
                return value
            } catch {
                try? execute("ROLLBACK")
                throw error
            }
        }
    }

    private func bind(
        _ bindings: [Binding],
        to statement: OpaquePointer
    ) throws {
        let transient = unsafeBitCast(
            -1,
            to: sqlite3_destructor_type.self
        )
        for (offset, value) in bindings.enumerated() {
            let index = Int32(offset + 1)
            let status: Int32
            switch value {
            case .text(let text):
                status = sqlite3_bind_text(statement, index, text, -1, transient)
            case .blob(let data):
                status = data.withUnsafeBytes { bytes in
                    sqlite3_bind_blob(
                        statement,
                        index,
                        bytes.baseAddress,
                        Int32(bytes.count),
                        transient
                    )
                }
            case .integer(let integer):
                status = sqlite3_bind_int64(statement, index, integer)
            }
            try check(status)
        }
    }

    private func check(
        _ status: Int32,
        allowed: Set<Int32> = [SQLITE_OK]
    ) throws {
        guard allowed.contains(status) else {
            throw sqliteError(status)
        }
    }

    private func sqliteError(_ status: Int32) -> OfflineRecordStoreError {
        OfflineRecordStoreError.sqlite(
            code: status,
            message: String(cString: sqlite3_errmsg(database))
        )
    }
}
