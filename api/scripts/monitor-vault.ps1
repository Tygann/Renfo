param([ValidateSet('connect','read','write')][string]$Action = 'connect')
$ErrorActionPreference = 'Stop'
$vaultDir = Join-Path $env:LOCALAPPDATA 'Renfo\monitor'
$vaultFile = Join-Path $vaultDir 'session.dpapi'
Add-Type -AssemblyName System.Security
try {
    if ($Action -eq 'read') {
        $bytes = [IO.File]::ReadAllBytes($vaultFile)
        $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
        [Console]::Out.Write([Text.Encoding]::UTF8.GetString($plain))
        exit 0
    }
    if ($Action -eq 'connect') {
        $secret = Read-Host 'Renfo Bot password (support@renfo.app; never an admin password)' -AsSecureString
        $credential = [PSCredential]::new('support@renfo.app', $secret)
        $headers = @{ apikey = 'sb_publishable_coQVz8AvMw3K9JYc8TvytQ_AUMCmOcl' }
        $body = @{ email = $credential.UserName; password = $credential.GetNetworkCredential().Password } | ConvertTo-Json -Compress
        $session = Invoke-RestMethod -Method Post -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/auth/v1/token?grant_type=password' -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0
        if ($session.user.id -ne 'd1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d') { throw 'Wrong identity' }
        $headers.Authorization = 'Bearer ' + $session.access_token
        $profile = @(Invoke-RestMethod -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/rest/v1/profiles?select=role&id=eq.d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' -Headers $headers -MaximumRedirection 0)
        if ($profile.Count -ne 1 -or $profile[0].role -ne 'user') { throw 'Bot must be a regular user' }
        $payload = @{ access_token = $session.access_token; refresh_token = $session.refresh_token; expires_at = ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() + $session.expires_in) } | ConvertTo-Json -Compress
    } else {
        $payload = [Console]::In.ReadToEnd()
        $validated = $payload | ConvertFrom-Json
        if (!$validated.refresh_token -or !$validated.access_token) { throw 'Invalid session' }
    }
    [IO.Directory]::CreateDirectory($vaultDir) | Out-Null
    $encrypted = [Security.Cryptography.ProtectedData]::Protect([Text.Encoding]::UTF8.GetBytes($payload), $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
    $temp = Join-Path $vaultDir ([Guid]::NewGuid().ToString() + '.tmp')
    [IO.File]::WriteAllBytes($temp, $encrypted)
    if ([IO.File]::Exists($vaultFile)) { [IO.File]::Replace($temp, $vaultFile, [NullString]::Value) } else { [IO.File]::Move($temp, $vaultFile) }
    if ($Action -eq 'connect') { Write-Output 'Renfo Bot session stored for this Windows user. Monitoring remains paused.' }
} catch {
    # HTTP errors can contain credentials; never emit the original exception.
    [Console]::Error.WriteLine('Renfo Bot credential operation failed. Check the dedicated bot sign-in and local vault access.')
    exit 1
}
