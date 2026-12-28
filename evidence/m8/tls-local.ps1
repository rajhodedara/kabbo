param([string]$CaddyExecutable = 'caddy')
$ErrorActionPreference='Stop'
$caddyExe = (Get-Command $CaddyExecutable -CommandType Application -ErrorAction Stop).Source
$certDir=Join-Path $env:TEMP ('kabbo-m8-tls-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory $certDir | Out-Null
$certificate=Join-Path $certDir 'localhost.pem'
$key=Join-Path $certDir 'localhost-key.pem'
$env:NODE_EXTRA_CA_CERTS=$certificate
openssl.exe req -x509 -newkey rsa:2048 -nodes -days 1 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost' -keyout $key -out $certificate 2> "$certDir/openssl.log"
$certName=$certificate.Replace('\','/')
$keyName=$key.Replace('\','/')
$env:KABBO_ALLOWED_ORIGINS='https://localhost:3443'
$env:PORT='3203'
$env:NODE_ENV='production'
$env:KABBO_TRUSTED_PROXY_IP='127.0.0.1'
$env:KABBO_OPERATOR_TOKEN=[guid]::NewGuid().ToString('N')
@"
{
    auto_https disable_redirects
    admin off
}
https://localhost:3443 {
    bind 127.0.0.1
    tls "$certName" "$keyName"
    @operator path /ops/*
    respond @operator 404
    reverse_proxy 127.0.0.1:3203 {
        header_up X-Real-IP {remote_host}
    }
}
"@ | Set-Content "$certDir/Caddyfile"
& $caddyExe validate --config "$certDir/Caddyfile" --adapter caddyfile
$target=Start-Process node -ArgumentList '--import','tsx','server/src/cli.ts' -WindowStyle Hidden -PassThru -RedirectStandardOutput "$certDir/server.log" -RedirectStandardError "$certDir/server-error.log"
$proxy=Start-Process $caddyExe -ArgumentList 'run','--config',"$certDir/Caddyfile",'--adapter','caddyfile' -WindowStyle Hidden -PassThru -RedirectStandardOutput "$certDir/caddy.log" -RedirectStandardError "$certDir/caddy-error.log"
try {
@'
import { io } from 'socket.io-client';
import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
const root = 'https://localhost:3443';
for (let i = 0; i < 20; i++) {
  try { if ((await fetch(root + '/health')).ok) break; } catch {}
  await sleep(250);
}
assert.deepEqual(await (await fetch(root + '/health')).json(), {ok:true});
const html = await (await fetch(root + '/?fixture=1')).text();
const source = html.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
assert(source);
const asset = await fetch(root + source);
assert.equal(asset.status, 200);
assert(!(await asset.text()).includes('TableFixtureApp'));
assert.equal((await fetch(root + '/ops/metrics')).status, 404);
const res = await fetch(root + '/api/rooms', {method:'POST',headers:{Origin:root},body:JSON.stringify({nickname:'TLS reviewer'})});
assert.equal(res.status, 201);
const auth = await res.json();
const s = io(root, {auth, transports:['websocket'], extraHeaders:{Origin:root}, reconnection:false});
try {
  const bind = await new Promise((resolve,reject) => {
    s.once('bind', resolve);
    s.once('connect_error', reject);
    setTimeout(() => reject(new Error('WSS bind timeout')), 4000).unref();
  });
  assert.equal(bind.state.viewerId, auth.playerId);
  console.log(JSON.stringify({proxy:'Caddy',https:true,wss:true,fixtureOmitted:true,metricsBlockedByProxy:true}, null, 2));
} finally { s.disconnect(); }
'@ | node --input-type=module | Tee-Object -FilePath evidence/m8/tls-check.json
  if ($LASTEXITCODE) { Get-Content "$certDir/caddy-error.log","$certDir/server-error.log"; exit $LASTEXITCODE }
} finally {
  if (!$target.HasExited) { Stop-Process -Id $target.Id }
  if (!$proxy.HasExited) { Stop-Process -Id $proxy.Id }
  Remove-Item -LiteralPath $key,$certificate
}
