param([ValidateSet('connect','connect-email','set-password','read','write')][string]$Action = 'connect')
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
    if ($Action -in @('connect','connect-email','set-password')) {
        # Hold the monitor run lock throughout interactive authentication.
        $journalDir = Join-Path $vaultDir 'journal'
        [IO.Directory]::CreateDirectory($journalDir) | Out-Null
        $setupLockPath = Join-Path $journalDir 'active-run.json'
        $setupLock = [IO.File]::Open($setupLockPath, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::Read)
        $lockBytes = [Text.Encoding]::UTF8.GetBytes((@{ id = [Guid]::NewGuid().ToString(); startedAt = [DateTimeOffset]::UtcNow.ToString('o'); purpose = 'interactive-auth'; pid = $PID } | ConvertTo-Json))
        $setupLock.Write($lockBytes, 0, $lockBytes.Length)
        $setupLock.Flush($true)
        $headers = @{ apikey = 'sb_publishable_coQVz8AvMw3K9JYc8TvytQ_AUMCmOcl' }
        if ($Action -eq 'set-password') {
            $bytes = [IO.File]::ReadAllBytes($vaultFile)
            $plain = [Security.Cryptography.ProtectedData]::Unprotect($bytes, $null, [Security.Cryptography.DataProtectionScope]::CurrentUser)
            $stored = [Text.Encoding]::UTF8.GetString($plain) | ConvertFrom-Json
            if (!$stored.access_token -or $stored.expires_at -le [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()) {
                Write-Host 'The saved session expired. Run connect-email again, then retry set-password.'
                exit 1
            }
            $headers.Authorization = 'Bearer ' + $stored.access_token
            $userUri = 'https://wtfywbnkrfqnktljvfcj.supabase.co/auth/v1/user'
            $user = Invoke-RestMethod -Uri $userUri -Headers $headers -MaximumRedirection 0 -TimeoutSec 30
            if ($user.id -ne 'd1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' -or $user.email -ne 'support@renfo.app') { throw 'Wrong identity' }
            $profile = @(Invoke-RestMethod -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/rest/v1/profiles?select=role&id=eq.d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' -Headers $headers -MaximumRedirection 0 -TimeoutSec 30)
            if ($profile.Count -ne 1 -or $profile[0].role -ne 'user') { throw 'Bot must be a regular user' }
            $secret = Read-Host 'New Renfo Bot password (support@renfo.app)' -AsSecureString
            $confirm = Read-Host 'Confirm new Renfo Bot password' -AsSecureString
            $password = [PSCredential]::new('bot', $secret).GetNetworkCredential().Password
            if (!$password -or $password -cne [PSCredential]::new('bot', $confirm).GetNetworkCredential().Password) {
                Write-Host 'Enter the same non-empty password twice.'
                exit 1
            }
            $body = @{ password = $password } | ConvertTo-Json -Compress
            $updated = Invoke-RestMethod -Method Put -Uri $userUri -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 30
            if ($updated.id -ne $user.id) { throw 'Unexpected account response' }
            Write-Output 'Renfo Bot password set.'
            exit 0
        }
        if ($Action -eq 'connect-email') {
            $body = @{ email = 'support@renfo.app'; create_user = $false } | ConvertTo-Json -Compress
            Invoke-RestMethod -Method Post -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/auth/v1/otp' -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 30 | Out-Null
            Write-Host 'Email requested for support@renfo.app. Copy the fresh sign-in link WITHOUT opening it.'
            Write-Host 'Paste only into the hidden prompt below, never into chat. Wrapped tracking links are not supported.'
            $secret = Read-Host 'Fresh email sign-in link' -AsSecureString
            $link = [Uri]([PSCredential]::new('link', $secret).GetNetworkCredential().Password.Trim())
            if ($link.Scheme -ne 'https' -or $link.Host -ne 'wtfywbnkrfqnktljvfcj.supabase.co' -or $link.Port -ne 443 -or $link.UserInfo -or $link.AbsolutePath -ne '/auth/v1/verify' -or $link.Fragment) { throw 'Unexpected link' }
            Add-Type -AssemblyName System.Web
            $query = [Web.HttpUtility]::ParseQueryString($link.Query)
            if ($query['type'] -ne 'magiclink' -or !$query['token']) { throw 'Fresh magic link required' }
            # Do not navigate the supplied URL or follow redirect_to.
            $body = @{ token_hash = $query['token']; type = 'email' } | ConvertTo-Json -Compress
            $session = Invoke-RestMethod -Method Post -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/auth/v1/verify' -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 30
        } else {
            $secret = Read-Host 'Renfo Bot password (support@renfo.app; never an admin password)' -AsSecureString
            $credential = [PSCredential]::new('support@renfo.app', $secret)
            $body = @{ email = $credential.UserName; password = $credential.GetNetworkCredential().Password } | ConvertTo-Json -Compress
            $session = Invoke-RestMethod -Method Post -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/auth/v1/token?grant_type=password' -Headers $headers -ContentType 'application/json' -Body $body -MaximumRedirection 0 -TimeoutSec 30
        }
        if ($session.user.id -ne 'd1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' -or $session.user.email -ne 'support@renfo.app' -or !$session.access_token -or !$session.refresh_token) { throw 'Wrong identity or missing session' }
        $headers.Authorization = 'Bearer ' + $session.access_token
        $profile = @(Invoke-RestMethod -Uri 'https://wtfywbnkrfqnktljvfcj.supabase.co/rest/v1/profiles?select=role&id=eq.d1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' -Headers $headers -MaximumRedirection 0 -TimeoutSec 30)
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
    if ($Action -in @('connect','connect-email')) { Write-Output 'Renfo Bot session stored for this Windows user. Monitoring remains paused.' }
} catch {
    # HTTP errors can contain credentials; never emit the original exception.
    [Console]::Error.WriteLine('Renfo Bot credential operation failed. Check the dedicated bot sign-in and local vault access.')
    exit 1
} finally {
    if ($setupLock) {
        $setupLock.Dispose()
        [IO.File]::Delete($setupLockPath)
    }
}
