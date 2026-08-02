import CryptoKit
import Foundation
import Security

public enum OfflineCipherError: Error, Equatable {
    case invalidContext
    case invalidKeyMaterial
    case keyUnavailable
    case keychainFailure(OSStatus)
    case authenticationFailed
}

public protocol OfflineKeyMaterialStore: Sendable {
    func load(tag: String) throws -> Data?
    func insertIfAbsent(_ value: Data, tag: String) throws -> Bool
}

public struct AppleKeychainKeyMaterialStore: OfflineKeyMaterialStore {
    private let service: String

    public init(service: String = "com.cobraclaro.mobile.offline-commands") {
        self.service = service
    }

    public func load(tag: String) throws -> Data? {
        let query: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: tag,
            kSecAttrSynchronizable: kCFBooleanFalse as Any,
            kSecReturnData: kCFBooleanTrue as Any,
            kSecMatchLimit: kSecMatchLimitOne,
        ]
        var result: CFTypeRef?
        let status = SecItemCopyMatching(query as CFDictionary, &result)
        if status == errSecItemNotFound {
            return nil
        }
        guard status == errSecSuccess, let value = result as? Data else {
            throw OfflineCipherError.keychainFailure(status)
        }
        return value
    }

    public func insertIfAbsent(_ value: Data, tag: String) throws -> Bool {
        let attributes: [CFString: Any] = [
            kSecClass: kSecClassGenericPassword,
            kSecAttrService: service,
            kSecAttrAccount: tag,
            kSecAttrSynchronizable: kCFBooleanFalse as Any,
            kSecAttrAccessible: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
            kSecValueData: value,
        ]
        let status = SecItemAdd(attributes as CFDictionary, nil)
        if status == errSecDuplicateItem {
            return false
        }
        guard status == errSecSuccess else {
            throw OfflineCipherError.keychainFailure(status)
        }
        return true
    }
}

public final class AESGCMOfflineCipher: @unchecked Sendable {
    public static let defaultKeyTag = "offline-command-aes-gcm-v1"

    private let keys: any OfflineKeyMaterialStore
    private let keyTag: String
    private let lock = NSLock()

    public init(
        keys: any OfflineKeyMaterialStore = AppleKeychainKeyMaterialStore(),
        keyTag: String = AESGCMOfflineCipher.defaultKeyTag
    ) {
        self.keys = keys
        self.keyTag = keyTag
    }

    public func seal(
        plaintext: Data,
        authenticatedContext: String
    ) throws -> Data {
        let context = try validatedContext(authenticatedContext)
        let sealed = try AES.GCM.seal(
            plaintext,
            using: try key(),
            authenticating: context
        )
        guard let combined = sealed.combined else {
            throw OfflineCipherError.authenticationFailed
        }
        return combined
    }

    public func open(
        ciphertext: Data,
        authenticatedContext: String
    ) throws -> Data {
        let context = try validatedContext(authenticatedContext)
        do {
            let box = try AES.GCM.SealedBox(combined: ciphertext)
            return try AES.GCM.open(
                box,
                using: try key(),
                authenticating: context
            )
        } catch let error as OfflineCipherError {
            throw error
        } catch {
            throw OfflineCipherError.authenticationFailed
        }
    }

    private func validatedContext(_ value: String) throws -> Data {
        guard
            !value.isEmpty,
            value.utf8.count <= 512,
            value.hasPrefix("cobraclaro.offline-command.v1:")
        else {
            throw OfflineCipherError.invalidContext
        }
        return Data(value.utf8)
    }

    private func key() throws -> SymmetricKey {
        try lock.withLock {
            if let existing = try keys.load(tag: keyTag) {
                return try decodedKey(existing)
            }
            let generated = SymmetricKey(size: .bits256)
            let data = generated.withUnsafeBytes { Data($0) }
            if try keys.insertIfAbsent(data, tag: keyTag) {
                return generated
            }
            guard let winner = try keys.load(tag: keyTag) else {
                throw OfflineCipherError.keyUnavailable
            }
            return try decodedKey(winner)
        }
    }

    private func decodedKey(_ data: Data) throws -> SymmetricKey {
        guard data.count == 32 else {
            throw OfflineCipherError.invalidKeyMaterial
        }
        return SymmetricKey(data: data)
    }
}
