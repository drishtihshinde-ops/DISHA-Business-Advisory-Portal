# DISHA project status — refreshed prototype

## Included in this revision
- Replaced the demo beneficiary name and default Waghodia/PIN profile with blank applicant and location fields.
- Added an applicant profile step (name, mobile, optional email) before the assisted/self application flow.
- The profile is stored in the current browser's localStorage for prototype continuity only.
- Reworked the landing page and product naming to a cleaner, Jan Samarth-inspired service layout.
- Removed claims that DISHA is an official Ministry/Jan Samarth portal and softened unsupported report assertions.
- Added a report guard so a dossier cannot be generated until an applicant profile, location and business assessment exist.
- Removed the recursive `dev: vercel dev` npm script. Start the local server with `npx vercel dev`.

## Not implemented / limitations
- No secure login, password system, OTP verification, cloud database, role-based access or account recovery.
- Do not enter Aadhaar, bank account numbers or other sensitive identity data.
- Scheme eligibility, subsidy, collateral, local market and feasibility outputs remain indicative and need source validation.
- This is an independent student prototype, not a government portal or loan sanctioning service.
