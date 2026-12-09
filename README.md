# @docsy/hugo

> **Experimental.** [Hugo][], packaged for the [Docsy][] project's own use.
> Docsy-based sites are welcome to use it too. It is not a general-purpose Hugo
> distribution: only the Hugo versions and edition that Docsy needs are
> published.

`@docsy/hugo` installs Hugo from npm with no install script: the binary comes in
a package for your platform, which npm selects by itself.

- The package's version is the version of Hugo that it installs.
- The edition is the standard one.
- The platforms are macOS, Linux on x64 and arm64, and Windows on x64.
- No package of the set has an install script, or a dependency outside the set.

## Use

Add the package at the Hugo version that your Docsy release supports, as an
exact version, and call `hugo` from your npm scripts:

```json
{
  "scripts": {
    "build": "hugo --minify",
    "serve": "hugo server"
  },
  "devDependencies": {
    "@docsy/hugo": "0.166.0"
  }
}
```

Your lockfile then pins Hugo, with an integrity hash for each platform's binary.
npm checks that hash when it installs. When `hugo` runs, the launcher checks the
version only, of the platform package that Node finds: where an install lacks
the package, Node also looks in the folders above the project and in
`NODE_PATH`.

In an npm script, `hugo` is this package's launcher only where the package is
installed. Where it is not, as after an install that omits dev dependencies, the
same script runs whichever `hugo` the system has, at its own version. For a
build that must use the pinned Hugo, install dev dependencies. To have the build
fail without the package, call the launcher by its path:

```json
{
  "scripts": {
    "build": "node node_modules/@docsy/hugo/bin/hugo.mjs --minify"
  }
}
```

## Troubleshooting

If `hugo` reports that a platform package is not installed, npm left it out,
which it does without an error when:

- The install omits optional dependencies. Install again without
  `--omit=optional`.
- The lockfile has no entry for the package, as one made on another platform
  can. Check that it lists the four platform packages, and make it again if not.
- The package's download fails. Install again.

If `hugo` reports a platform package at another version, the one for this
launcher is missing, and Node found another in its place: beside an alias, in a
folder above the project, or through `NODE_PATH`. Install again.

If `hugo` reports no package for your platform, install Hugo [another
way][install].

## Development

This repo holds the launcher (`bin/hugo.mjs`), the list of the Hugo versions to
publish (`versions.json`), and the scripts that fetch a version's release assets
and pack the set from them (`scripts/`). Hugo's binaries are never committed.

`versions.json` names the release assets of each version, with their SHA-256,
the newest version first. An asset that does not match is neither kept nor
packed.

```sh
node scripts/fetch.ts VERSION build/assets
npm test
```

_`VERSION`_ is a Hugo version of the list. The first command downloads its four
release assets, about 100 MB. The checks then pack the set from them, install it
in a scratch consumer from the tarballs, and run it. They pack on macOS only,
read nothing from the network, and publish nothing. They check the newest
version of the list, unless `HUGO_VERSION` names another.

[Docsy]: https://www.docsy.dev
[Hugo]: https://gohugo.io
[install]: https://gohugo.io/installation/
