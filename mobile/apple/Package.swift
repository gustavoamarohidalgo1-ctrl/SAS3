// swift-tools-version: 6.0

import PackageDescription

let package = Package(
    name: "CobraClaroMobileSecurity",
    platforms: [
        .iOS(.v16),
        .macOS(.v13),
    ],
    products: [
        .library(
            name: "CobraClaroMobileSecurity",
            targets: ["CobraClaroMobileSecurity"]
        ),
    ],
    targets: [
        .target(
            name: "CobraClaroMobileSecurity",
            linkerSettings: [
                .linkedFramework("Security"),
                .linkedLibrary("sqlite3"),
            ]
        ),
        .executableTarget(
            name: "CobraClaroMobileSecurityVerification",
            dependencies: ["CobraClaroMobileSecurity"]
        ),
    ]
)
