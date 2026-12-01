# Security policy

**English** | [한국어](SECURITY.ko.md)

## Supported versions

Only the latest `main` is supported. Side Viewer has no tags or releases: a fix lands on
`main`. To get it, run `git pull` in your clone, then `node install.mjs` again.

## Reporting a vulnerability

**Don't report a vulnerability in a public issue, pull request or discussion.** Report it
privately to the maintainers through GitHub: open the repository's **Security** tab and press
**Report a vulnerability**, or go straight to
[https://github.com/ukkiee/herdr-side-viewer/security/advisories/new](https://github.com/ukkiee/herdr-side-viewer/security/advisories/new).

Please include:

- what the problem is, and what someone could do with it (its impact);
- the steps to reproduce it, ideally with files anyone can make;
- the Herdr version (`herdr-app --version`) and your OS, and, when a remote space is part
  of it, the OS of the machine that space runs on;
- the Side Viewer commit you installed (`git rev-parse HEAD` in your clone).

## What to expect

Replies and fixes are best effort, with no set deadline. The follow-up happens in the
private report.

## What the mod runs and writes

[Before you add it](README.md#before-you-add-it) in the README lists what the mod runs and
writes, on this Mac and on another machine: the programs, your files, Herdr's keys, layout
and shared state, its data folder, and what goes over the network.
