import { expect, test } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

test.skipIf(process.platform !== "win32")("email setup verifies identity, rejects unsafe links and roles, and protects the vault", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "renfo-email-test-"));
  const script = path.resolve("scripts/monitor-vault.ps1").replaceAll("'", "''");
  try {
    for (const scenario of ["success", "host", "role", "identity", "used"]) {
      const root = path.join(directory, scenario);
      const mock = `
function Read-Host {
  param($Prompt, [switch]$AsSecureString)
  $hostName = if ($env:RENFO_TEST_CASE -eq 'host') { 'evil.example' } else { 'wtfywbnkrfqnktljvfcj.supabase.co' }
  $value = [Security.SecureString]::new(); "https://$hostName/auth/v1/verify?token=fake-link-secret&type=magiclink".ToCharArray() | ForEach-Object { $value.AppendChar($_) }; return $value
}
function Invoke-RestMethod {
  param($Method, $Uri, $Headers, $ContentType, $Body, $MaximumRedirection)
  if ($MaximumRedirection -ne 0) { throw 'Redirects allowed' }
  if ($Uri.EndsWith('/otp')) {
    $request = $Body | ConvertFrom-Json
    if ($request.create_user -ne $false -or $request.email -ne 'support@renfo.app') { throw 'Wrong OTP request' }
    return @{}
  }
  if ($Uri.EndsWith('/verify')) {
    if ($env:RENFO_TEST_CASE -eq 'host') { throw 'Unsafe link reached exchange' }
    if ($env:RENFO_TEST_CASE -eq 'used') { throw 'fake-link-secret expired' }
    $request = $Body | ConvertFrom-Json
    if ($request.token_hash -ne 'fake-link-secret' -or $request.type -ne 'email') { throw 'Wrong verification' }
    $id = if ($env:RENFO_TEST_CASE -eq 'identity') { 'wrong-user' } else { 'd1be6ffb-c3d6-47a9-b0aa-dcb9bd90798d' }
    return @{user=@{id=$id;email='support@renfo.app'};access_token='fake-access';refresh_token='fake-refresh';expires_in=3600}
  }
  if ($Uri.Contains('/profiles?')) {
    $role = if ($env:RENFO_TEST_CASE -eq 'role') { 'admin' } else { 'user' }
    return @{role=$role}
  }
  throw 'Unexpected endpoint'
}
& '${script}' -Action connect-email
`;
      const result = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", mock], {
        env: { ...process.env, LOCALAPPDATA: root, RENFO_TEST_CASE: scenario }, encoding: "utf8", windowsHide: true,
      });
      expect(result.status, result.stderr).toBe(scenario === "success" ? 0 : 1);
      expect(result.stdout + result.stderr).not.toMatch(/fake-link-secret|fake-access|fake-refresh/);
      const vault = path.join(root, "Renfo", "monitor", "session.dpapi");
      expect(fs.existsSync(vault)).toBe(scenario === "success");
      if (fs.existsSync(vault)) expect(fs.readFileSync(vault).includes(Buffer.from("fake-refresh"))).toBe(false);
      expect(fs.existsSync(path.join(root, "Renfo", "monitor", "journal", "active-run.json"))).toBe(false);
    }
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}, 30000);
