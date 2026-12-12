# Finish the Boxseat deployment

Chrome rendered the [production sign-in page](https://incubyte-event-bookinglive.vercel.app/login). Clicking **Sign in** targeted `http://localhost:3000/api/auth/login`. That address points to each visitor’s own computer. The verification intercepted the request before transmission. Production authentication and inventory changes still require a connected API.

## Steps for the repository owner

1. **Deploy the API and PostgreSQL on Render.** If you already created them, open the existing service. Otherwise create a Blueprint from this repository, select the verified application branch `phase-3-authentication`, and use the root `render.yaml`. Set `CORS_ORIGIN=https://incubyte-event-bookinglive.vercel.app` with no trailing slash. The Blueprint links the database and generates the JWT secret. Check that the deployment log shows successful migrations and a listening API. Copy its public HTTPS origin.
2. **Correct the Vercel production setting.** Open your frontend project’s environment variables. Set `VITE_API_BASE_URL` for **Production** to the actual Render origin followed by `/api`. For example, if Render shows `https://your-service.onrender.com`, enter `https://your-service.onrender.com/api`. Redeploy the frontend to Production. Vite embeds this value during the build.
3. **Provision the first admin.** From an environment that can reach the production database, set the backend’s `DATABASE_URL` privately, build the backend, and follow [Provision an administrator from PowerShell](../README.md#provision-an-administrator-from-powershell). Use an email that has never registered as a customer. Keep passwords, database URLs and tokens in your credential manager or provider settings.
4. **Provide a test event for live verification.** Sign in as the admin and create a clearly labeled future assessment event with at least two available seats. Send the public Render origin and the event code in this conversation. I can then test registration, login, event search, booking, cancellation, restored availability, and customer access restrictions against production.
5. **Finalize the assessment archive after the last interaction.** Add the original user-facing export or supported share link for every assessment session under `prompts/`. Check that the final exchange is present. The current JSONL is a partial dialogue snapshot. Review visibility before sharing it: the local submission branch now tracks `origin/assessment-submission`. Keep the documented attribution exception for historical commit `7569a8b`.
6. **Submit the verified revision.** Choose the assessment’s public GitHub or Git bundle option. For a bundle, commit the completed archive and verification evidence, then run the following from the finished submission branch, replacing the filename with your full name. Submit after Git reports that the bundle is okay.

   ```powershell
   git bundle create "../Your Full Name.bundle" assessment-submission
   git bundle verify "../Your Full Name.bundle"
   ```

The [verification report](verification.md) contains the local test results, coverage and CI evidence.
