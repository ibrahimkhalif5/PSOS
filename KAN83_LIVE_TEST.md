# KAN-83 developer-controlled live test

**December 29, 2026 - F2 live verification passed.** The developer confirmed all 27 Postman Desktop requests, including expected denials, using synthetic messages in an existing controlled Gmail mailbox. The mailbox was not empty or dedicated. Live checks covered Google OAuth, monitoring approval, sender and label precedence, unrelated mail exclusion, manual sync, deduplication, Source listing and detail, per-message approval and withdrawal, text retrieval, automatic polling and monitoring deactivation.

Request 18 initially returned 404. The opaque ID now binds the Source, MIME path and part ID. Only the latest authorized Gmail read supplies the external attachment ID for download. The live PDF download passed real ClamAV scanning and both Postman and independent PowerShell SHA-256 checks.

**Future runs.** The instructions below recommend a dedicated empty test mailbox for isolation. Run only with permission and synthetic test accounts. Nothing here is a production setup. Use a private Windows test profile with a fresh Postman Desktop Free cookie jar and an isolated browser profile. Do not clear an existing jar, reuse the regular app database, save secrets in the collection or run the whole collection.

The worker has **no mailbox allowlist**. It polls every due approved connection in the database. A Postman variable, worker concurrency of one or a small batch cannot isolate it. Use the fresh loopback replica set below, one owner and one connection, with no other clients or backend instances. Do not start the worker if any gate fails. Leave existing grants and data alone.

## 1. Prerequisites and ClamAV

Use fresh Windows PowerShell terminals from the repository root. Use the existing Node dependencies, MongoDB Server 9.0, configured Windows ClamAV installation, a private development Google web OAuth client and Gmail API access. Allow the dedicated mailbox as a Google test user and register `http://localhost:4000/api/integrations/gmail/callback`. Supply `GOOGLE_OAUTH_CLIENT_ID` and `GOOGLE_OAUTH_CLIENT_SECRET` through existing private development configuration. No additional scope is needed. Stop other local app processes first. Keep the isolated database and scanner on loopback.

In terminal A, if clamd is already healthy, leave it running. Otherwise start the existing daemon with current signatures. Check `clamd.conf` first for `TCPAddr 127.0.0.1`, `TCPSocket 3310` and the KAN-82 scan limits in README.

```powershell
Set-Location "$env:LOCALAPPDATA\ParentSOS\ClamAV"
.\freshclam.exe --config-file=.\freshclam.conf
if ($LASTEXITCODE -ne 0) { throw 'Resolve the signature update first' }
.\clamd.exe --config-file=.\clamd.conf
```

In terminal B, build and generate the exact synthetic fixture. Keep this terminal open through shutdown.

```powershell
$ErrorActionPreference = 'Stop'
npm.cmd run build
if ($LASTEXITCODE -ne 0) { throw 'Build failed' }
$env:KAN83_ROOT = Join-Path $env:LOCALAPPDATA ('ParentSOS\kan83-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $env:KAN83_ROOT | Out-Null
$fixture = Join-Path $env:KAN83_ROOT 'kan83-test.pdf'
node -e "require('fs').writeFileSync(require('path').join(process.env.KAN83_ROOT,'kan83-test.pdf'),require('./dist/test/uploadFixtures.js').samplePdf('KAN83'),{flag:'wx'})"
if ($LASTEXITCODE -ne 0) { throw 'Fixture failed' }
$hash = '4652bcb1208f4323d46099c1cc5c601d2d4fc6c585755453c183381b4c0d8659'
if ((Get-FileHash -LiteralPath $fixture -Algorithm SHA256).Hash -ne $hash) { throw 'Unexpected fixture' }
$clam = Join-Path $env:LOCALAPPDATA 'ParentSOS\ClamAV'
Get-NetTCPConnection -LocalPort 3310 -State Listen | Select-Object LocalAddress,LocalPort
& "$clam\clamdscan.exe" "--config-file=$clam\clamd.conf" --ping=5:1
if ($LASTEXITCODE -ne 0) { throw 'ClamAV ping failed' }
& "$clam\clamdscan.exe" "--config-file=$clam\clamd.conf" --stream $fixture
if ($LASTEXITCODE -ne 0) { throw 'Expected a clean scan' }
Write-Output $fixture
```

Expect only the loopback listener, a successful ping and an OK scan. The fixture is 832 bytes. Never attach a personal file.

## 2. Dedicated database and temporary backend settings

Continue in B. Port 27183 must be free. These commands create a new private directory and process. Neither `.env` nor any existing database needs editing. Only use the root created above.

```powershell
if (Get-NetTCPConnection -LocalPort 27183 -State Listen -ErrorAction SilentlyContinue) { throw 'Port already occupied' }
$env:KAN83_SET = 'kan83' + [guid]::NewGuid().ToString('N')
$db = Join-Path $env:KAN83_ROOT 'db'
New-Item -ItemType Directory -Path $db | Out-Null
$mongoArgs = @('--bind_ip','127.0.0.1','--port','27183','--replSet',$env:KAN83_SET,'--dbpath',('"' + $db + '"'),'--oplogSize','50','--logpath',('"' + $env:KAN83_ROOT + '\mongod.log"'))
$labServer = Start-Process -FilePath 'C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe' -ArgumentList $mongoArgs -PassThru -WindowStyle Hidden
$env:KAN83_PID = [string]$labServer.Id
$env:MONGODB_URI = "mongodb://127.0.0.1:27183/kan83?replicaSet=$env:KAN83_SET"
$env:PORT = '4000'
$env:NODE_ENV = 'development'
$env:FRONTEND_ORIGIN = 'http://localhost:5173'
$env:SESSION_SECRET = node -p "require('crypto').randomBytes(32).toString('base64url')"
$env:GOOGLE_TOKEN_ENCRYPTION_KEY = node -p "require('crypto').randomBytes(32).toString('base64url')"
$env:GOOGLE_OAUTH_CALLBACK_URL = 'http://localhost:4000/api/integrations/gmail/callback'
$env:TERMS_OF_SERVICE_VERSION = 'synthetic-f1'
$env:PRIVACY_POLICY_VERSION = 'synthetic-f1'
$env:EMAIL_VERIFICATION_TOKEN_TTL_SECONDS = '600'
$env:RESEND_API_KEY = ' '
$env:CLAMAV_PORT = '3310'
$env:UPLOADS_ENABLED = 'false'
$env:UPLOAD_STORAGE = 'local'
$env:UPLOAD_LOCAL_DIRECTORY = Join-Path $env:LOCALAPPDATA 'ParentSOS\objects'
$env:GMAIL_SYNC_WORKER_ENABLED = 'false'
$env:GMAIL_SYNC_INTERVAL_MS = '60000'
$env:GMAIL_SYNC_TICK_MS = '15000'
$env:GMAIL_SYNC_CONTINUATION_MS = '30000'
$env:GMAIL_SYNC_LOOKBACK_MS = '3600000'
```

Uploads stay off so the KAN-82 cleanup worker leaves existing objects alone. Gmail uses the independent in-memory scanner. The test keys last only for this shell. Use the same shell and keys for both backend starts. Use the other Stage C and E defaults from README.

Create only the synthetic fixture account `owner83@example.test`. The following setup uses the registration and verification services directly in the new replica set. The verification token stays in process and no delivery service is used. The password is a **new synthetic ParentSOS password**, never a Google password. Use 16 to 32 characters with letters, digits and an underscore or hyphen, using only those character types. Keep it private for the browser and Postman login.

```powershell
$secret = Read-Host 'Temporary synthetic test password' -AsSecureString
$env:KAN83_PASSWORD = [pscredential]::new('test', $secret).GetNetworkCredential().Password
@'
import mongoose from 'mongoose';
import { join } from 'node:path';
import { registerUser } from './dist/services/registerUser.js';
import { validateRegistrationInput } from './dist/validation/registerUser.js';
import { createEmailVerificationChallenge } from './dist/services/emailVerificationTokens.js';
import { verifyEmailToken } from './dist/services/verifyEmail.js';
const e = process.env;
const host = '127.0.0.1:27183';
const name = e.KAN83_SET;
const uri = 'mongodb://' + host + '/kan83?replicaSet=' + name;
if (!/^kan83[a-f0-9]{32}$/.test(name) || e.MONGODB_URI !== uri || e.NODE_ENV !== 'development') throw Error('Wrong target');
const c = new mongoose.mongo.MongoClient('mongodb://' + host, { directConnection:true, serverSelectionTimeoutMS:15000 });
try {
  const admin = c.db('admin');
  const args = (await admin.command({getCmdLineOpts:1})).argv;
  const pid = (await admin.command({serverStatus:1})).pid;
  if (String(pid) !== e.KAN83_PID || !args.includes(name) || !args.includes(join(e.KAN83_ROOT,'db'))) throw Error('Wrong process');
  await admin.command({replSetInitiate:{_id:name,members:[{_id:0,host}]}});
} finally { await c.close() }
await mongoose.connect(uri,{serverSelectionTimeoutMS:20000,autoCreate:false,autoIndex:false});
try {
  if ((await mongoose.connection.db.listCollections().toArray()).some(v => !v.name.startsWith('system.'))) throw Error('Expected empty database');
  const input = validateRegistrationInput({firstName:'Test',email:'owner83@example.test',password:e.KAN83_PASSWORD,
    ageConfirmed:true,acceptTermsOfService:true,acceptPrivacyPolicy:true});
  if (!input.success || !/^[A-Za-z0-9_-]{16,32}$/.test(e.KAN83_PASSWORD)) throw Error('Invalid synthetic input');
  const owner = await registerUser(input.value);
  if (owner.status !== 'created') throw Error('Account setup failed');
  const challenge = await createEmailVerificationChallenge({_id:new mongoose.Types.ObjectId(owner.id),emailVerifiedAt:null});
  if ((await verifyEmailToken(challenge.rawToken)).status !== 'verified') throw Error('Verification failed');
  console.log('Isolated fixture ready');
} finally { await mongoose.disconnect() }
'@ | node --input-type=module
$setupExit = $LASTEXITCODE
Remove-Item Env:KAN83_PASSWORD
$secret.Dispose()
if ($setupExit -ne 0 -or $labServer.HasExited) { throw 'Stop and inspect isolated setup' }
npm.cmd start
```

Expect `Isolated fixture ready`, then MongoDB connected and port 4000 listening. Keep the worker off through request 20.

## 3. Browser, Postman and mailbox selection

Use terminal C for **one** local page on 5173. The existing OAuth helper is sufficient for this test. This command serves it without changing the frontend or using the older helper's fixed port 3000.

```powershell
node -e "const page=require('fs').readFileSync('dev/gmail-oauth-test.html');require('http').createServer((req,res)=>{if(req.url!=='/'){res.writeHead(404);return res.end()}res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store'});res.end(page)}).listen(5173,'localhost')"
```

For a separate frontend integration check, stop the helper first and run `npm.cmd --prefix client run dev -- --host localhost --port 5173 --strictPort`. Actual UI integration remains pending.

Import `postman/ParentSOS.postman_collection.json` into the isolated Desktop Free profile. Use a fresh private local environment. Do not import or edit any existing private environment, globals or cookies. Keep values local and mask the password. No iteration data, monitor, synced examples or copied IDs are needed.

| Variable | Local value |
| --- | --- |
| `baseUrl` | `http://localhost:4000` |
| `frontendOrigin` | `http://localhost:5173` |
| `kan83Password` | The synthetic password from step 2 |
| `gmailTestMailbox` | Exact primary address of the dedicated empty Gmail recipient |
| `kan83Sender` | Exact address of controlled sender A |
| `kan83BlockedSender` | Exact address of different controlled sender B |

Use a third controlled sender C distinct from A, B and the recipient. Avoid aliases, signatures, forwarding, filters, unrelated traffic and shared Google accounts. No environment overrides for variables beginning `f1`. Use **KAN-83 F1 - Controlled Gmail verification** only. **Send individually** in number order. A folder script stops runner progression and guards order and selection. A skip, failed assertion or unexpected response means stop and inspect. Never save the edited approvals. On early exit after activation use request 25, then 26. Keep the same Postman profile throughout.

### A through C. Setup and explicit consent

| Request | Expected result |
| --- | --- |
| 01 | GET Sources with Disable cookie jar on this request only. Expect 401 `UNAUTHENTICATED`. |
| 02 | POST login for the synthetic owner. Expect 200 and a session cookie managed by Postman. |
| 03 | POST empty household. Expect 201. |
| Pause | Open `http://localhost:5173/` in the isolated browser, sign in as `owner83@example.test`, choose Gmail and grant access only to the dedicated recipient. Expect a successful callback. In that mailbox create two empty labels named exactly `ParentSOS-KAN83-Allow` and `ParentSOS-KAN83-Block`. |
| 04 | GET connections. Expect 200 and exactly one connected account matching `gmailTestMailbox`. |
| 05 | GET monitoring. Expect 200, disabled and four empty arrays. |
| 06 | POST sync. Expect 409 `GMAIL_MONITORING_DISABLED`. |
| 07 | GET labels. Expect 200. Capture both exact IDs. |
| 08 | PUT preferences. Expect 200, allowed A and Allow label, blocked B and Block label. |
| 09 | GET monitoring. Expect 200, still disabled. Review all four selections, revision and policy. |
| 10 | Only if correct, change `monitoringApproved` from `null` to `true` in the unsaved request body. PUT monitoring. Expect 200, enabled and a server approval time. Close the edit without saving. |

### D and E. Human-sent fixtures, manual discovery and content

**Only after approval** wait at least two seconds. The developer controls all test mail. Use separate plain-text messages with the exact subjects and one-line bodies below. Apply labels to individual messages in the recipient before manual sync. Leave spam and trash empty. Record each receipt time, spacing deliveries apart for identification. Only M1 has a file. Send M1 last among M1-M4 to distinguish it by time. No automatic mail is generated.

| When | From | Subject | Body | Recipient label and expected outcome |
| --- | --- | --- | --- | --- |
| D | B | KAN83 M2 blocked sender | Synthetic blocked sender | Allow, blocked by sender |
| D | A | KAN83 M3 blocked label | Synthetic blocked label | Block, blocked despite approved sender |
| D | C | KAN83 M4 unrelated | Synthetic no match | Neither, excluded |
| D | A | KAN83 M1 manual | KAN-83 synthetic notice | Neither, allowed by sender. Attach the generated `kan83-test.pdf`. |
| F only | C | KAN83 M5 automatic | Synthetic label only | Allow only, eligible by label |
| G only | A | KAN83 M6 disabled | Synthetic monitoring off | Neither, no intake |

Check both block cases directly in Gmail before 11. Give Gmail time to index the messages and labels. Run the two manual calls close together. If the first complete pass reports zero because indexing is delayed, repeat 11 promptly. For late results outside the manual overlap, restart with a fresh isolated fixture. Never approve an unexpected reference.

| Request | Expected result |
| --- | --- |
| 11 | POST sync. 200, manual, complete, worker off and one registration. |
| 12 | POST sync again. 200 and zero new registrations. Duplicate counts can be zero outside the overlap. |
| 13 | GET Sources. 200, one unapproved reference on one page. Capture only that ID. |
| 14 | GET detail. 200, referenced, no subject, body or raw provider IDs. Match `receivedAt` to M1 in UTC. If ambiguous, stop. |
| 15 | GET content. 403 `CONTENT_APPROVAL_REQUIRED`. |
| 16 | Only for confirmed M1, change `contentApproved` from `null` to `true` locally. POST approval. Expect 200 and true. Close without saving. |
| 17 | GET content. 200 with the M1 plain text and one unverified PDF reference. Capture its opaque ID. |
| 18 | GET download. 200 after a clean scan, no-store, nosniff, attachment disposition, 832 bytes and the expected SHA-256. Save the response via Postman's Save response to file as `download.pdf` in the directory printed for the fixture. |
| 19 | POST withdrawal. 200 with false. |
| 20 | GET content again. 403 `CONTENT_APPROVAL_REQUIRED`. |

#### Optional recovery for older builds after an attachment 404

Skip this recovery section after a successful 18. If 01-17 passed and 18 failed on the earlier build, preserve the original PowerShell terminal B, MongoDB process on 27183, ClamAV, keys, Postman profile and session. Do not repeat setup or switch databases. After building the corrected backend, press Ctrl+C **only in terminal B** to stop the old backend. In that same terminal run

```powershell
if (!$labServer -or $labServer.HasExited -or !$env:KAN83_SET -or
    $env:MONGODB_URI -ne "mongodb://127.0.0.1:27183/kan83?replicaSet=$env:KAN83_SET" -or
    !$env:SESSION_SECRET -or !$env:GOOGLE_TOKEN_ENCRYPTION_KEY -or $env:PORT -ne '4000') {
  throw 'Stop. Restore the original isolated shell before restarting.'
}
$env:GMAIL_SYNC_WORKER_ENABLED = 'false'
npm.cmd start
```

Wait for port 4000. Repeat **17** to replace the previous opaque ID in `f1File`. Expect 200 and the same unverified test PDF. **18** must use this new value. Do not copy an ID, reapprove, restart the sequence or send more mail. Expect 200 and the PDF checks above. Save the response and continue with 19 and 20 only after success. If 18 still returns 404, stop and report only the status, safe error code and whether the ID stayed equal across two fresh 17 responses. Do not share the IDs, provider response, cookies or credentials.

#### Verify the saved PDF

Stop the backend with Ctrl+C in B after 20. Verify the saved bytes there.

```powershell
$saved = Join-Path $env:KAN83_ROOT 'download.pdf'
if ((Get-FileHash -LiteralPath $saved -Algorithm SHA256).Hash -ne $hash) { throw 'Download mismatch' }
```

### F. Automatic discovery with no manual sync

In B verify the process, database and only connected account again before starting. No one else may use this instance. Do not continue if another mailbox, owner, server or database could be involved. Keep the same terminal, port, keys and `MONGODB_URI`. This check is a preflight only. It cannot restrict future connections.

```powershell
if ($labServer.HasExited) { throw 'Test server exited' }
$env:KAN83_MAILBOX = Read-Host 'Exact dedicated Gmail address from step 04'
@'
import mongoose from 'mongoose';
import { GmailConnectionModel } from './dist/models/GmailConnection.js';
import { UserModel } from './dist/models/User.js';
const e = process.env;
const uri = 'mongodb://127.0.0.1:27183/kan83?replicaSet=' + e.KAN83_SET;
if (!/^kan83[a-f0-9]{32}$/.test(e.KAN83_SET) || e.MONGODB_URI !== uri || e.NODE_ENV !== 'development') throw Error('Wrong target');
await mongoose.connect(uri,{autoCreate:false,autoIndex:false,serverSelectionTimeoutMS:5000});
try {
  const pid = (await mongoose.connection.db.admin().command({serverStatus:1})).pid;
  const owner = await UserModel.findOne({email:'owner83@example.test'}).select('_id');
  if (String(pid) !== e.KAN83_PID || !owner || await UserModel.countDocuments() !== 1 ||
      await GmailConnectionModel.countDocuments() !== 1 ||
      !await GmailConnectionModel.exists({user:owner._id,email:e.KAN83_MAILBOX.trim().toLowerCase(),
        status:'connected','monitoringApproval.approvedBy':owner._id})) throw Error('Unexpected account or grant');
} finally { await mongoose.disconnect() }
'@ | node --input-type=module
$gate = $LASTEXITCODE
Remove-Item Env:KAN83_MAILBOX
if ($gate -ne 0) { throw 'Do not enable the worker' }
$env:GMAIL_SYNC_WORKER_ENABLED = 'true'
npm.cmd start
```

Wait for the worker startup message. Deliver **M5 only now** and apply Allow promptly. **No POST sync from this point.** A 60-second normal delay includes up to 10% jitter plus the next tick, any persisted due time and provider latency. Wait for indexing. Repeat a pending GET while waiting. A failed test does not advance the sequence. Check `failure`, `paused`, `retryAt` and `nextRunAt` before retrying.

| Request | Expected result |
| --- | --- |
| 21 | GET status. 200, worker enabled, automatic, complete, last success later than the manual pass and M5 delivery. |
| 22 | GET Sources. 200, exactly M1 and M5 by receipt time, distinct and unapproved. |
| 23 | After another interval GET status. 200 and a later automatic completion. |
| 24 | GET Sources. 200, still exactly two references. |

### G. Deactivate and stop

25. PUT disable. Expect 200 with monitoring disabled and no approval timestamp.
26. GET status. Expect 200, disabled and no scheduled work. Deliver M6 only now. Wait at least 100 seconds.
27. GET status again. Expect 200, still disabled, no run, retry or completion. References may become hidden on deactivation. This confirms the public state. Automated tests separately verify zero provider searches.

Stop the backend in B with Ctrl+C and the browser helper in C with Ctrl+C. Stop clamd in A only if started for this test. In B shut down only the disposable instance. Leave its files private for authorized cleanup. The directory can contain encrypted tokens, sessions and pseudonymous references. No retention or deletion policy is implied.

```powershell
$env:GMAIL_SYNC_WORKER_ENABLED = 'false'
if ($labServer.HasExited) { throw 'Lab already stopped' }
@'
import mongoose from 'mongoose';
const c = new mongoose.mongo.MongoClient('mongodb://127.0.0.1:27183',{directConnection:true,serverSelectionTimeoutMS:3000});
try {
  const admin = c.db('admin');
  const opts = await admin.command({getCmdLineOpts:1});
  const pid = (await admin.command({serverStatus:1})).pid;
  if (String(pid) !== process.env.KAN83_PID || !opts.argv.includes(process.env.KAN83_SET)) throw Error('Wrong process');
  try { await admin.command({shutdown:1}) }
  catch (err) { if (err.name !== 'MongoNetworkError') throw err }
} finally { await c.close() }
'@ | node --input-type=module
if ($LASTEXITCODE -ne 0 -or !$labServer.WaitForExit(30000)) { throw 'Check isolated mongod status' }
```

Close the temporary shell and isolated profiles. Keep credentials, response history, captured IDs and cookie jars private. Do not export runtime values. Return to the usual development environment only with polling off.

**Optional separate grant checks** require explicit authorization and an expendable Google account with no other grants of value. Gmail disconnection removes the local connection before best-effort Google revocation. A shared Google grant can affect Calendar. Provider-side revocation may be detected on the next provider request and require reconnect. Neither is part of this sequence. No Gmail originals or Calendar events are modified by the backend test.
