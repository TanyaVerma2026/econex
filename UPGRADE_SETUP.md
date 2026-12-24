# EcoNex Upgrade Pack — Setup Notes

This project remains compatible with the existing Firebase web SDK v11.10.0 setup.

## 1. Google sign-in
In Firebase Console:
1. Open Authentication → Sign-in method.
2. Enable Google and save.
3. Check Authentication → Settings → Authorized domains and add the exact domain used by the deployed EcoNex site.
4. Test both Login and Register pages using a Google account.

Google identity sign-in normally provides a verified email claim for trusted Google email identities. Email/password accounts must click the verification email before accessing protected pages.

## 2. Email verification and disposable domains
`js/auth.js` sends a verification email after email/password registration and rejects a small list of common disposable-email domains. This is only a practical front-end filter, not a complete disposable-domain intelligence service. A determined user can use an unlisted disposable provider. The Firestore rules independently require `email_verified == true` for protected collections. The configured Admin UID is explicitly exempted so the existing admin account is not locked out.

Collector accounts created by the Admin are also required to verify their email on first login. The login flow sends the verification email again if the account is not verified.

## 3. Social profile URLs — required manual configuration
The uploaded project did not contain actual EcoNex Instagram, Facebook, LinkedIn or YouTube profile URLs. No profile URLs have been invented.
Open `js/social-links.js` and replace the empty strings in `ECONEX_SOCIAL_LINKS` with the official HTTPS profile URLs. The configured links then appear in all header/footer social-link mount points.

## 4. Live location
The location button uses browser Geolocation and requires the user to grant permission. It works on HTTPS websites and localhost. Coordinates are stored as numeric `latitude` and `longitude` fields; the resident can still edit the readable address. Reverse geocoding uses BigDataCloud's public reverse-geocoding endpoint and is best-effort; if it is unavailable, coordinates are still saved and the address can be typed manually. Do not treat browser GPS as proof that a report is genuine.

## 5. Photo uploads and Firebase billing
Photo uploads remain disabled intentionally. As of 3 February 2026, Cloud Storage for Firebase requires the Blaze pay-as-you-go plan. Spark projects cannot access Cloud Storage buckets; upload calls fail with 402/403. There is no fixed monthly amount: Blaze requires a linked billing account and charges depend on storage, download traffic, operations and bucket location. The new `*.firebasestorage.app` bucket has documented no-cost usage allowances, but the project still needs Blaze. The Google Cloud Always Free Storage tier is limited to US-CENTRAL1, US-EAST1 and US-WEST1. This project is configured in `asia-south1`, so do not assume that US Always Free tier applies.
The form retains a disabled photo control and Firestore still requires `imageUrl` to be empty. No Storage SDK, bucket or billing setup was added, respecting the Spark-plan constraint. If billing is ever approved, implement Storage Rules, image MIME/size limits, malware/content moderation and cleanup before enabling uploads.

## 6. Collection analytics
The admin dashboard counts pickup tasks, not kilograms/tonnes. The project did not collect a measured waste weight, so it would be misleading to label the numbers as mass. New collector/admin completion actions save `collectedAt`; daily counts and monthly rankings use that timestamp. Older already-collected records without `collectedAt` still count toward the all-time completed total, but cannot be accurately assigned to a day/month and are excluded from date-based reports.

## 7. EcoPoints
EcoPoints are intentionally non-cash recognition points. The Admin can award exactly 20 points once per dumping report only after the report is verified and its collection status is `collected`. A deterministic ledger document ID prevents duplicate awards; Firestore rules allow only the Admin to create ledger entries, and residents can read only their own entries. Residents see their total and a recognition tier on the dashboard. Do not promise cash, vouchers or discounts unless EcoNex has a funded sponsor and a separate audited redemption process. This design avoids creating a direct financial liability.

## 8. Deploying Firestore rules
Copy the complete contents of `firestore.rules` into Firebase Console → Firestore Database → Rules, then Publish. Test using the Firebase Rules Playground or separate resident, collector and admin accounts. Keep the configured Admin UID unchanged unless you deliberately rotate the admin account.

## 9. Analytics interpretation
- Total Collected: pickup task documents with status `collected`.
- Pending: task documents with status `pending`.
- In Progress: task documents with status `in_progress`.
- Daily collection: tasks whose `collectedAt` falls on the admin's local calendar day.
- Monthly leaderboard: tasks whose `collectedAt` falls in the admin's current local month.
- Per-collector totals: grouped by the internal `assignedTo` UID, displayed with the collector name snapshot/directory lookup.
