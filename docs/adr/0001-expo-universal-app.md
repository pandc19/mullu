# ADR-0001: One Expo app for iOS, web and Android

Status: Accepted | Date: 2026-12-30

## Context

Expenses are logged on a phone, while reviews and imports are easier on a large screen. One developer will build everything. A SaaS would need Android too.

## Decision

Build one Expo app with Expo Router. Deploy the web version first and add it to the iPhone's home screen. Produce the native iOS build during phase 1.

## Alternatives

- **Next.js web app only:** better for dense desktop tables and public pages, but no home screen widgets or Siri shortcuts, and a second app would follow.
- **SwiftUI:** the best iPhone experience, but no web or Android.
- **Flutter:** capable, but splits the language between app, server and importer.

## Consequences

- Most code is shared, and the app can be used before any App Store work.
- Distributing the iOS build through TestFlight or the App Store requires a paid Apple Developer account.
- Large tables and charts on the web take more care. The marketing site should be a separate project.
- Widgets need some native code.
- Revisit if the desktop web becomes the main way people use the product.
