import Foundation

public enum AppleOfflineStoreFactoryError: Error, Equatable {
    case applicationSupportUnavailable
    case invalidFileName
}

public enum AppleOfflineStoreFactory {
    public static func makeStore(
        baseDirectory: URL? = nil,
        fileName: String = "cobraclaro-offline-v1.sqlite"
    ) throws -> AtomicSQLiteRecordStore {
        let databaseURL = try prepareDatabaseURL(
            baseDirectory: baseDirectory,
            fileName: fileName
        )
        let store = try AtomicSQLiteRecordStore(path: databaseURL.path)
        try applyProtection(to: databaseURL)
        return store
    }

    public static func prepareDatabaseURL(
        baseDirectory: URL? = nil,
        fileName: String = "cobraclaro-offline-v1.sqlite"
    ) throws -> URL {
        guard
            fileName.range(
                of: #"^[A-Za-z0-9][A-Za-z0-9._-]{7,80}\.sqlite$"#,
                options: .regularExpression
            ) != nil
        else {
            throw AppleOfflineStoreFactoryError.invalidFileName
        }
        let manager = FileManager.default
        guard let root = baseDirectory ?? manager.urls(
            for: .applicationSupportDirectory,
            in: .userDomainMask
        ).first else {
            throw AppleOfflineStoreFactoryError.applicationSupportUnavailable
        }
        let directory = root
            .appendingPathComponent("CobraClaro", isDirectory: true)
            .appendingPathComponent("Offline", isDirectory: true)
        try manager.createDirectory(
            at: directory,
            withIntermediateDirectories: true,
            attributes: [
                .protectionKey:
                    FileProtectionType.completeUntilFirstUserAuthentication,
            ]
        )
        var resourceValues = URLResourceValues()
        resourceValues.isExcludedFromBackup = true
        var protectedDirectory = directory
        try protectedDirectory.setResourceValues(resourceValues)
        return directory.appendingPathComponent(fileName, isDirectory: false)
    }

    private static func applyProtection(to databaseURL: URL) throws {
        let attributes: [FileAttributeKey: Any] = [
            .protectionKey:
                FileProtectionType.completeUntilFirstUserAuthentication,
        ]
        let manager = FileManager.default
        for suffix in ["", "-wal", "-shm"] {
            let path = databaseURL.path + suffix
            if manager.fileExists(atPath: path) {
                try manager.setAttributes(attributes, ofItemAtPath: path)
            }
        }
    }
}
