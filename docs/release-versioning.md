# FreeBench releases

The root package.json version identifies the app, CLI and MCP server. Use SemVer
2.0.0 and prefix the identical version with v for Git tags and GitHub Releases.
The repository name, API path, router generation and FB-Eval suite have separate
lifecycles. Compare benchmark scores within the same suite and seed.

Use patch for compatible fixes, minor for compatible features and major for
breaking changes. While below 1.0, document incompatible changes in the next
minor release and include migration instructions.

1. Put release notes under Unreleased in CHANGELOG.md.
2. Preview with `npm run release -- minor --dry-run`. Omit the dry-run flag
   when preparing the release. Review both package manifests, both root version
   fields in package-lock.json and the dated changelog.
3. Run `npm test -- tests/versioning.test.ts` and `npm run build:cli`.
   Check `node packages/cli/dist/freebench.mjs --version` against the planned tag.
4. Only with publication approval, tag the tested commit, publish the GitHub
   Release from that tag and deploy the same commit. Pushing a version tag
   triggers npm publishing. Check the public footer and GitHub latest release
   together. Never move an existing release tag.
