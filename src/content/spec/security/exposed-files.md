---
title: "Exposed files and version disclosure"
slug: exposed-files
category: security
summary: "A public site must not serve its source control folder, configuration files, backups or database dumps. It should not list directories or announce exact software versions either."
status: required
order: 130
appliesTo: [all]
relatedSlugs: [robots-txt, well-known-overview, security-txt, error-pages, redirect-by]
updated: "2026-12-25T00:00:00.000Z"
sources:
  - title: "Application Security Verification Standard 5.0 — V13.4 Unintended Information Leakage"
    url: "https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x22-V13-Configuration.md"
    publisher: "OWASP"
  - title: "Review Old Backup and Unreferenced Files for Sensitive Information"
    url: "https://wstg.owasp.org/latest/06-Configuration_and_Deployment_Management/03-Review_Old_Backup_and_Unreferenced_Files_for_Sensitive_Information"
    publisher: "OWASP"
  - title: "RFC 9309 — Robots Exclusion Protocol"
    url: "https://www.rfc-editor.org/rfc/rfc9309.html#name-security-considerations"
    publisher: "IETF"
  - title: "RFC 9110 — HTTP Semantics, Server"
    url: "https://www.rfc-editor.org/rfc/rfc9110.html#name-server"
    publisher: "IETF"
---

## What it is

A web server hands out any file it can reach, whether or not a page links to it. Files that were never meant to be public end up there by accident:

- the `.git/` or `.svn/` folder, copied along with the site;
- configuration files such as `.env`, which hold passwords and API keys;
- copies left behind by an editor or a person, such as `config.php.bak` or `site-old.zip`;
- database dumps, log files and deployment files.

Three beliefs keep them there:

- **"Nobody links to it, so nobody will find it."** Scanners do not follow links. They ask every site for the same list of well-known names.
- **"`robots.txt` hides it."** It does the opposite. RFC 9309 warns that listing a path there "exposes them publicly".
- **"Directory listing is off, so the files are safe."** They still answer to anyone who asks for them by name. The files inside `.git/` have predictable names, so an exposed folder can give away the source code with listings switched off.

## Why it matters

One readable file can hand over the whole site. A configuration file gives away the database password, a dump gives away every customer record, and a `.git/` folder can give away the source code and its history, including secrets deleted long ago. The people harmed are the visitors whose data it was.

OWASP's Application Security Verification Standard puts keeping source control folders off the site in its first and most basic level.

## How to implement

**Keep the files out of the public folder.** This is the real fix. Publish the output of a build, or a named list of files, and never a copy of the working folder. Keep configuration, logs and backups outside the folder that the web server serves.

**Then block what might slip through:**

- Refuse any path with a part that starts with a dot, **except [`/.well-known/`](/spec/well-known/well-known-overview/)**. Blocking that as well breaks certificate renewal, `security.txt` and password managers.
- Refuse backup and data extensions such as `.bak`, `.old`, `.sql` and `.log`.
- Answer `404`, as for any page that [does not exist](/spec/resilience/error-pages/).
- Turn off directory listings.
- Turn off public listing and public read access on cloud storage, unless the bucket exists to serve the site.
- Keep debug modes, status pages and internal documentation off the public site.

**If something was exposed, treat every secret in it as stolen.** Replace the passwords and keys. Deleting the file does not take back the copies.

### Version headers

Many servers and frameworks announce themselves in `Server`, `X-Powered-By` or `X-AspNet-Version`. RFC 9110 says a server should not send "needlessly fine-grained detail" there. Drop the version number, and drop `X-Powered-By` altogether, since browsers make no use of it.

Keep this in proportion. Hiding a version does not fix a vulnerable one, and there are other ways to recognise software. Updating comes first.

This site ships it: only the build output is published, `/.git/HEAD` and `/.env` answer `404`, and the `Server` header carries no version number.

## Common mistakes

- Uploading the whole project folder to the web root.
- Making a quick backup next to the original "for five minutes".
- Blocking `.git/` but not `.env`, or the reverse.
- Putting secret paths in `robots.txt`.
- Shipping an API key inside a JavaScript bundle. Everything sent to the browser is public, including source maps.
- Adding the rule to the main site and forgetting the staging copy.

## Verification

Check only sites that you run.

```
curl -s -o /dev/null -w "%{http_code}\n" https://example.com/.git/HEAD
curl -s -o /dev/null -w "%{http_code}\n" https://example.com/.env
```

Expect `404` or `403`. If you see `200`, look at the body: some sites answer every unknown path with a normal page, which is a [soft 404](/spec/seo/soft-404/).

- Open a folder that has no index page, such as `/images/`. It must not show a list of files.
- `curl -sI https://example.com/` should show no version numbers in `Server`, and no `X-Powered-By`.
- `https://example.com/.well-known/security.txt` must still work.
- List the files in your last deployment, and look for anything you would not publish.
