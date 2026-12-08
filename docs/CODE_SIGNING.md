# Code signing Jumpcut

Code signing replaces **“Unknown publisher”** with a verified publisher and is the
single biggest trust improvement you can make for a Windows installer. It is not a
magic antivirus bypass: false positives can still happen, especially while a
publisher is new. Signing plus clean releases, checksum-verified updates, and
false-positive reports is the practical combination.

## What actually helps

| Step | Effect |
| --- | --- |
| Authenticode-sign the app `.exe`, installer, and uninstaller | Windows shows a verified publisher and the files can be verified with `signtool` |
| Timestamp signatures | Signatures stay valid after the certificate expires |
| Keep releases signed consistently | SmartScreen publisher reputation builds over time |
| Submit false positives to Microsoft and AV vendors | Gets specific detections corrected |
| Ship clean builds | No debug/test files, no packers, no obfuscation, no unnecessary executables |

**Do not use a self-signed certificate for distribution.** Users get an untrusted
publisher warning, and SmartScreen/AV get no reputation benefit.

## Understanding SmartScreen and antivirus

- **SmartScreen** looks at publisher reputation and download reputation. A valid
  OV or EV signature usually changes the warning from “Unknown publisher” to a
  verified publisher, but a brand-new signed release can still warn until it builds
  reputation. EV historically helped more; modern SmartScreen is reputation-based,
  so EV is not an absolute guarantee.
- **Antivirus** is separate. Signing may reduce heuristic suspicion, but a new
  Electron + NSIS app that bundles FFmpeg can still be flagged. Submit the exact
  file to Microsoft and the other vendors whose products detect it. Keep the same
  publisher identity and don’t re-sign the same version with different content.
- **The bundled `ffmpeg.exe` / `ffprobe.exe` are third-party binaries.** They are
  not signed by Jumpcut. Do not sign third-party binaries with your certificate
  as if you built them; if one is flagged, report it to the FFmpeg build provider
  and the AV vendor.

## Option 1 — SignPath Foundation (free for eligible OSS)

For a public GPL project, this is usually the best starting point:
[SignPath Foundation](https://signpath.org/terms.html) issues an Authenticode
certificate to the foundation and signs eligible open-source artifacts from GitHub
Actions. There is no certificate purchase and no private key to manage.

Requirements include a public repository, an OSI-approved license, active
maintenance, and no proprietary components. Jumpcut is GPL-3.0-or-later and its
runtime components are open source, so it is a plausible candidate. Acceptance is
discretionary; apply through SignPath.

The trade-off: the publisher shown is **SignPath Foundation**, not “Raffael
Vincent”. That is normal for OSS projects and still gives users a verified
publisher. If you want your own publisher name, use a commercial certificate.

Typical integration:

1. Apply to SignPath Foundation and connect the GitHub repository.
2. Create a SignPath project and a signing policy for the Windows installer.
3. Add a GitHub Actions step that submits the built `.exe` to SignPath and
   downloads the signed artifact.
4. Upload the **signed** installer (and the signed app executable) to GitHub
   Releases, never the unsigned build.

SignPath’s action and policy setup is documented in their onboarding; signing
happens after `npm run dist` creates the artifacts.

## Option 2 — Commercial OV/EV certificate

Certum, DigiCert, GlobalSign, Sectigo, and SSL.com offer Windows code-signing
certificates. As of the June 2023 CA/Browser Forum requirements, publicly trusted
code-signing private keys must live on a FIPS 140-2 hardware token or cloud HSM.
You generally cannot get an exportable `.pfx` for a newly issued certificate.

Rough market positioning (verify current pricing and availability):

| Option | Typical cost | Publisher | Notes |
| --- | --- | --- | --- |
| [Certum Open Source Code Signing](https://certum.eu/) | discounted (around €69 + card/reader, or cloud) | Your verified identity | Designed for OSS; hardware card or SimplySign cloud |
| Standard OV certificate | roughly $150–300/year + token/HSM | Your verified identity | Widely available; reputation builds over downloads |
| EV certificate | higher | Your verified identity | Strongest validation; may help SmartScreen, but no guarantee |
| Microsoft Artifact Signing (Azure Trusted Signing) | about $9.99/month + Azure subscription | Your verified identity | Region-restricted: individuals currently US/Canada; organizations only select regions. Check eligibility for Indonesia before buying. |

For a developer based in Indonesia, a traditional OV or Certum OSS certificate is
more straightforward than Microsoft Artifact Signing.

### Signing with a certificate store / hardware token

Once the certificate is installed (USB token, virtual card, or cloud signing
client), sign the built files with the platform signing tool. The exact command
depends on the CA’s provider, but a typical signtool invocation is:

```powershell
signtool sign `
  /sha1 <CERT_THUMBPRINT> `
  /fd SHA256 `
  /tr http://timestamp.digicert.com `
  /td SHA256 `
  .\release\win-unpacked\Jumpcut.exe

signtool sign `
  /sha1 <CERT_THUMBPRINT> `
  /fd SHA256 `
  /tr http://timestamp.digicert.com `
  /td SHA256 `
  .\release\Jumpcut-Setup-<version>.exe
```

**Sign the inner app executable before packaging the installer, then sign the
installer.** Signing only the setup executable leaves the application exe inside
it unsigned, which AV and SmartScreen can inspect.

Electron-builder can sign both automatically when it can access a certificate.
For compatible certificate setups, set:

```powershell
$env:CSC_LINK = "C:\path\to\certificate.pfx"   # or a base64-encoded PFX
$env:CSC_KEY_PASSWORD = "certificate-password"
npm run dist
```

New hardware-backed certificates usually require the CA’s own signing
integration instead of `CSC_LINK`; follow the CA’s electron-builder or signtool
instructions.

## Option 3 — Cloud HSM / signing service

Cloud HSM products such as SSL.com eSigner, DigiCert KeyLocker, or a CA-provided
signing agent let CI sign without exporting the private key. Signing normally
uses the vendor’s `signtool` provider or CLI. This is the practical route for a
commercial certificate used from GitHub Actions.

## CI wiring

If you use a PFX-compatible certificate, add these repository secrets:

- `CSC_LINK` — path to the PFX or base64-encoded PFX
- `CSC_KEY_PASSWORD` — its password

The `build` workflow already passes them to `npm run dist`; when they are absent,
electron-builder skips signing and produces an unsigned build. For hardware-token
or cloud-signing setups, replace the build step with the CA’s signing integration
or use SignPath.

## Verify a signed installer

```powershell
Get-AuthenticodeSignature .\release\Jumpcut-Setup.exe |
  Format-List Status, StatusMessage, SignerCertificate, TimeStamperCertificate

signtool verify /pa /all .\release\Jumpcut-Setup.exe
```

A good release shows `Status: Valid` and a timestamp. Both the app exe and the
installer should be signed. Check the version information and SHA-256 after
signing; signing changes the file hash.

## After signing: SmartScreen and antivirus

1. **Publish the signed installer consistently** on every release.
2. **Submit false positives** to Microsoft:
   - [Microsoft Security Intelligence file submission](https://www.microsoft.com/en-us/wdsi/filesubmission)
   - Include the installer URL, SHA-256, detection name, and a short description
     (“open-source video player/trimmer; installer bundles FFmpeg”).
3. **Report to other vendors** whose engines flag it (VirusTotal shows which).
4. **Check before publishing:** scan the release on VirusTotal and test a clean
   Windows VM. A low detection count is normal for a new publisher; a single
   generic heuristic can often be cleared by submission.
5. **Build reputation.** SmartScreen is not a switch; it accumulates publisher and
   download reputation over releases. Keep the same certificate, publisher name,
   and release channel.

Code signing is necessary for a professional Windows release. It is not a
guarantee that every antivirus engine will stay silent forever.
