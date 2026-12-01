# Independent GitHub Releases

The fork publishes installable VSIX files to GitHub Releases, not to the Visual Studio Marketplace or Open VSX. Each extension is released independently from the same monorepo.

## Release from GitHub Actions

1. Open **Actions → Release selected extension → Run workflow**.
2. Select the reviewed branch (normally `dev`), component, and a new numeric version (`X.Y.Z`).
3. The workflow builds only that component, checks its VSIX manifest, and then creates one Git tag and one GitHub Release for the selected source commit. Download the VSIX from that release.

The workflow must already be on the default branch for manual dispatch. If Actions are disabled on the fork, enable them in the repository's Actions tab first.

## Release with Git tags

Alternatively, tag a reviewed commit containing the release workflow, then push the tag:

| Component | Tag example | Release asset |
| --- | --- | --- |
| SQLTools core | `core/v0.28.7` | `core-v0.28.7.vsix` |
| Oracle | `driver.oracle/v0.1.18` | `driver.oracle-v0.1.18.vsix` |
| MySQL | `driver.mysql/v0.6.8` | `driver.mysql-v0.6.8.vsix` |
| PostgreSQL | `driver.pg/v0.5.0` | `driver.pg-v0.5.0.vsix` |
| SQL Server | `driver.mssql/v0.5.0` | `driver.mssql-v0.5.0.vsix` |
| SQLite | `driver.sqlite/v0.5.5` | `driver.sqlite-v0.5.5.vsix` |

Versions are examples, not released versions. Always select a new version for the specific component.

```sh
git tag driver.oracle/v0.1.18
git push origin driver.oracle/v0.1.18
```

The tag version becomes the VSIX manifest version for that build. It does not rewrite the source branch or bump unrelated packages. If a shared core change requires a compatible driver update, release both components with separate tags.

## Install

Download the VSIX from [Releases](https://github.com/Hello-DaTang/vscode-sqltools/releases) and use VS Code **Extensions → Install from VSIX...**, or:

```sh
code --install-extension driver.oracle-v0.1.18.vsix
```

The Oracle fork uses the ID `Hello-DaTang.sqltools-driver-oracle` and depends on `mtxr.sqltools`. Disable the original community Oracle driver before installing the fork. Existing core and other driver IDs are unchanged and may be replaced by Marketplace updates; disable automatic updates for any customized extensions until their identities are deliberately migrated together.

## Failure behavior

No release is published when the build or VSIX verification fails. A tag pushed manually remains in Git even if the build fails. Re-run failed Actions jobs after correcting transient problems; for source fixes use a new version/tag. A release already present is never overwritten. Each release contains only the requested component's VSIX; there is no global latest release across independent version streams.
