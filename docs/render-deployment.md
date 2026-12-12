# Deploy Boxseat with Render and Vercel

The existing frontend is [Boxseat on Vercel](https://incubyte-event-bookinglive.vercel.app/login). Production registration reached https://boxseat-api.onrender.com/api/auth/register. These steps document future setup. The owner reports successful admin provisioning via a temporary Render start command after external database access failed, followed by restoring the normal command and removing temporary settings.

1. **Open Render and connect GitHub.** In the Render Dashboard choose **New → Blueprint**, authorize access to `satyajeetch1991/incubyte-event-booking`, and select that repository. If you already created the Boxseat Blueprint, open it and sync the existing resources.
2. **Select the application branch.** Choose `phase-3-authentication` and the Blueprint path `render.yaml` at the repository root. Review the proposed `boxseat-api` web service and `boxseat-db` PostgreSQL database. Both specify the free plan. Review the free database expiration date before using it for the assessment. Apply the Blueprint. It links the internal database URL, generates the JWT secret, and sets the exact Vercel origin for CORS. [Render Blueprint reference](https://render.com/docs/blueprint-spec) · [Free service limits](https://render.com/docs/free)
3. **Verify the API.** Open **boxseat-api → Logs**. Look for successful migration deployment followed by `Listening on port`. Copy the service's public HTTPS origin. Open that origin followed by `/api/events` in a private browser window. An HTTP 401 JSON response is expected because discovery requires login. A Render error page or 502 means the API still needs attention.
4. **Connect the existing frontend.** In your Vercel project open **Settings → Environment Variables**. Set `VITE_API_BASE_URL` for **Production** to the HTTPS origin copied in step 3 followed by `/api`. In **Deployments**, redeploy the production frontend after saving. Open the login page and inspect the browser Network tab while signing in. The request should go to the Render origin at `/api/auth/login`. Registration and login should now work.
5. **Create the administrator.** The Blueprint permits internal database access. To use the documented PowerShell provisioning command from your computer, temporarily allow only your current public IP with a `/32` rule in the database’s external access settings. Copy the external database URL from Render into a password manager. In a private PowerShell terminal at the repository root, run the following. Enter the URL into the hidden prompt. Remove the temporary IP rule immediately after provisioning, including if the command fails.

   ```powershell
   npm.cmd ci
   npm.cmd run build -w @booking/backend
   $dbCredential = Get-Credential -UserName database -Message 'Paste the Render external database URL into Password'
   try {
     $env:DATABASE_URL = $dbCredential.GetNetworkCredential().Password
     $admin = Get-Credential -Message 'Enter a new admin email and a password of at least 12 characters'
     @{ name = 'Administrator'; email = $admin.UserName; password = $admin.GetNetworkCredential().Password } |
       ConvertTo-Json -Compress | node apps/backend/dist/provision-admin.js
     if ($LASTEXITCODE -ne 0) { throw 'Admin provisioning failed. Check the preceding message.' }
   } finally {
     Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
     Remove-Variable admin,dbCredential -ErrorAction SilentlyContinue
   }
   ```

6. **Verify the booking flow.** Sign in as the admin and create a future assessment event with at least two seats. Compare inventory before booking and after cancellation. See the [production results](verification.md#production-verification).
