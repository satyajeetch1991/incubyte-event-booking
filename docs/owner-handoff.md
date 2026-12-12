# Final assessment checklist

1. [x] Review the [requirements matrix, measured test results and live evidence](verification.md). The API, SPA, database and business rules have implementation and test evidence. Current screenshots show sign-in, mobile discovery and booking history. Admin and cancellation screenshots are optional additional evidence.
2. [ ] Confirm the assessment receipt preceded the first commit 30966fb dated 11 December 2026. Review the TDD history. Later combined commits give less evidence of individual red and green steps. Existing AI-assisted commit 7569a8b lacks the mandatory trailer. Preserve history and disclose this exception to the assessor. A subsequent trailer cannot correct that commit.
3. [ ] Add your own reflection to README under My AI Usage, including what you reviewed, changed or learned. Record your deployment and admin setup work.
4. [ ] Reconcile every AI session. The 46-record prompts/assessment-dialogue.jsonl ends before the latest deployment and verification work and excludes tool activity. Include original user-facing exports or permitted share links, including this final exchange and any separate sessions. Review personal data and credentials before sharing. Check the already published branch for transcript visibility.
5. [ ] Review pending documentation, archive and owner edits. Approve the final commit with accurate attribution. Verify the working tree is clean. Previous bundles predate these changes.
6. [ ] Replace the name below with your full name. From the submission branch, create a fresh single-branch clone to exclude unrelated local tool refs. Compare the original and cloned HEAD hashes before packaging. Run each command separately and stop on failure.

   ```powershell
   git status --short --branch
   git rev-parse HEAD
   git clone --no-local --single-branch --branch assessment-submission . ../boxseat-export
   Set-Location ../boxseat-export
   git rev-parse HEAD
   git bundle create "../Your Full Name.bundle" --all
   git bundle verify "../Your Full Name.bundle"
   git bundle list-heads "../Your Full Name.bundle"
   git clone "../Your Full Name.bundle" ../boxseat-review
   git -C ../boxseat-review rev-parse HEAD
   git -C ../boxseat-review ls-files prompts screenshots docs README.md
   ```

7. [ ] Check that verification reports the bundle is okay, the review clone matches the intended commit, and the original archives are present. Submit through the assessment's upload link with the live frontend URL. Retain the submission receipt.
