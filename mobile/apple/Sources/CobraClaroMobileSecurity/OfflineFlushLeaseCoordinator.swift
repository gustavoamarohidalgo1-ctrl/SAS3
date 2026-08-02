import Foundation

public enum OfflineFlushLeaseError: Error, Equatable {
    case invalidConfiguration
    case leaseLost
    case renewalFailed
}

public struct OfflineFlushLeaseConfiguration: Equatable, Sendable {
    public let ttlMilliseconds: Int64
    public let renewalIntervalMilliseconds: Int64

    public init(
        ttlMilliseconds: Int64 = 15_000,
        renewalIntervalMilliseconds: Int64 = 5_000
    ) throws {
        guard
            ttlMilliseconds >= 1_000,
            ttlMilliseconds <= 120_000,
            renewalIntervalMilliseconds >= 100,
            renewalIntervalMilliseconds * 2 <= ttlMilliseconds
        else {
            throw OfflineFlushLeaseError.invalidConfiguration
        }
        self.ttlMilliseconds = ttlMilliseconds
        self.renewalIntervalMilliseconds = renewalIntervalMilliseconds
    }
}

public struct OfflineFlushLeaseContext: Equatable, Sendable {
    public let partitionKey: String
    public let owner: String
    public let fencingToken: Int64

    public func checkCancellation() throws {
        try Task.checkCancellation()
    }
}

public enum OfflineExclusiveLeaseResult<Value: Sendable>: Sendable {
    case acquired(Value)
    case contended
}

public final class OfflineFlushLeaseCoordinator: @unchecked Sendable {
    public typealias Clock = @Sendable () -> Int64
    public typealias Sleeper = @Sendable (UInt64) async throws -> Void

    private let store: AtomicSQLiteRecordStore
    private let owner: String
    private let configuration: OfflineFlushLeaseConfiguration
    private let clock: Clock
    private let sleeper: Sleeper

    public init(
        store: AtomicSQLiteRecordStore,
        owner: String = "apple-\(UUID().uuidString.lowercased())",
        configuration: OfflineFlushLeaseConfiguration,
        clock: @escaping Clock = {
            Int64((Date().timeIntervalSince1970 * 1_000).rounded(.down))
        },
        sleeper: @escaping Sleeper = { nanoseconds in
            try await Task.sleep(nanoseconds: nanoseconds)
        }
    ) {
        self.store = store
        self.owner = owner
        self.configuration = configuration
        self.clock = clock
        self.sleeper = sleeper
    }

    public func withExclusiveLease<Value: Sendable>(
        partitionKey: String,
        operation: @escaping @Sendable (
            OfflineFlushLeaseContext
        ) async throws -> Value
    ) async throws -> OfflineExclusiveLeaseResult<Value> {
        guard let lease = try store.tryAcquireLease(
            partitionKey: partitionKey,
            owner: owner,
            nowMilliseconds: clock(),
            ttlMilliseconds: configuration.ttlMilliseconds
        ) else {
            return .contended
        }
        let context = OfflineFlushLeaseContext(
            partitionKey: lease.partitionKey,
            owner: lease.owner,
            fencingToken: lease.fencingToken
        )
        defer {
            _ = try? store.release(lease)
        }

        let value = try await withThrowingTaskGroup(
            of: Value?.self,
            returning: Value.self
        ) { group in
            group.addTask {
                .some(try await operation(context))
            }
            group.addTask { [self] in
                try await renewUntilCancelled(lease)
                return nil
            }
            guard let first = try await group.next(), let value = first else {
                group.cancelAll()
                throw OfflineFlushLeaseError.leaseLost
            }
            group.cancelAll()
            return value
        }
        return .acquired(value)
    }

    private func renewUntilCancelled(
        _ lease: OfflinePartitionLease
    ) async throws {
        let interval = UInt64(
            configuration.renewalIntervalMilliseconds
        ) * 1_000_000
        while true {
            try await sleeper(interval)
            try Task.checkCancellation()
            do {
                guard try store.renew(
                    lease,
                    nowMilliseconds: clock(),
                    ttlMilliseconds: configuration.ttlMilliseconds
                ) != nil else {
                    throw OfflineFlushLeaseError.leaseLost
                }
            } catch let error as OfflineFlushLeaseError {
                throw error
            } catch {
                throw OfflineFlushLeaseError.renewalFailed
            }
        }
    }
}
