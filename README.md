# Zovo plugins

Optional, trusted source packages for the [Zovo engine](https://github.com/kon-rad/zovo). Each directory contains a package manifest and its app-relative TypeScript sources. The engine pins a reviewed revision and verifies the file set before compilation. These packages run with the same privileges as Zovo.

- **projects** provides Projects and Areas, their pages, API, reports and command line tools.
- **ring** provides wearable readings, sleep history, API and the local pull command.

Use Settings → Plugins in a compatible Zovo release. Enable the desired ID in the vault addons list, build the app, and restart it. The engine supplies shared contracts, authentication, database migrations and registration. Disable before removing. Stored records survive disabling.

Derived from Zovo f694c61 under the repository license. Submit changes on a branch and validate the engine build and affected tests before updating the engine pin.
