param(
  [Parameter(Mandatory = $true)]
  [string]$Path
)

if (-not (Test-Path -LiteralPath $Path)) {
  Write-Error "File not found: $Path"
  exit 1
}

$resolved = (Resolve-Path -LiteralPath $Path).Path
$signature = Get-AuthenticodeSignature -LiteralPath $resolved

Write-Host "File:      $resolved"
Write-Host "Status:    $($signature.Status)"
Write-Host "Message:   $($signature.StatusMessage)"

if ($signature.SignerCertificate) {
  Write-Host "Publisher: $($signature.SignerCertificate.Subject)"
  Write-Host "Thumbprint: $($signature.SignerCertificate.Thumbprint)"
}

if ($signature.TimeStamperCertificate) {
  Write-Host "Timestamp: $($signature.TimeStamperCertificate.NotBefore) - $($signature.TimeStamperCertificate.NotAfter)"
} else {
  Write-Host 'Timestamp: none (this signature will expire with the certificate)'
}

if ($signature.Status -ne 'Valid') {
  exit 1
}

Write-Host 'Signature is valid.'
