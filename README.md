# Meerkat Health

Practice management and medical aid claims for Namibian practices. From consultation to payment.

The app is Next.js. The database, live updates, claim checks, and scheduled SMS queue run on Convex. The interface uses shadcn/ui, coloured with Meerkat Deep Blue `#102D54`, Meerkat Blue `#2866B5`, and sun gold `#F5BA55`, and set in DejaVu Sans.

## Run it

In this folder, start the backend and the app in two terminals:

```bash
npm run backend
npm run dev
```

The first time, `npm run backend` creates a local Convex deployment and writes `.env.local`. Open [http://localhost:3000](http://localhost:3000).

## Demo practice

Demo data is off unless the Convex deployment has `ALLOW_DEMO=true`. Turn it on for a local deployment (never on one holding real patients):

```bash
npx convex env set ALLOW_DEMO true
```

The sign-in screen can then open a fictional Windhoek practice. The password is `MeerkatDemo2026`.

| Email | Role |
| --- | --- |
| demo@meerkat.health | Secretary |
| doctor@meerkat.health | Doctor |
| admin@meerkat.health | Practice admin |
| platform@meerkat.health | Platform admin |

Sign-in is password only for now. Turn the authenticator back on before any real patient record is stored:

```bash
npx convex env set REQUIRE_AUTHENTICATOR true
```

With it on, the demo authenticator code is shown on the sign-in screen and changes every 30 seconds. Turn that hint off under Practice → Team for a real practice.

Tariff codes, ICD-10 codes, and claim rules shipped with the demo are samples for the pilot. They are not Namaf’s licensed coding structure.

## Deploy to production

Production runs the backend on a Convex cloud deployment and the app on Vercel.

1. In the Convex dashboard, open the production deployment and create a production deploy key (Settings → URL and deploy key).
2. Push the backend and turn the authenticator on. Keep `ALLOW_DEMO` unset:

   ```bash
   CONVEX_DEPLOY_KEY=... npx convex deploy
   CONVEX_DEPLOY_KEY=... npx convex env set REQUIRE_AUTHENTICATOR true
   ```

   `ANTHROPIC_API_KEY` (and optionally `ANTHROPIC_MODEL`) can be set the same way to turn on the AI helpers.

3. Create the first platform admin. Choose a strong password of your own:

   ```bash
   CONVEX_DEPLOY_KEY=... npx convex run auth:createPlatformAdmin '{"name":"Your Name","email":"you@example.com","password":"..."}'
   ```

   At first sign-in the app asks this account to enrol an authenticator app.

4. On Vercel, import the project, add `CONVEX_DEPLOY_KEY` as an environment variable for Production, and set the build command to:

   ```bash
   npx convex deploy --cmd 'npm run build'
   ```

   That deploys the backend with each release and sets `NEXT_PUBLIC_CONVEX_URL` for the build.

## What version 1 covers

- Password sign-in with practice roles, and an authenticator that can be switched on
- Patients, medical aid, dependants, consent, and card or ID scans
- An appointment diary with provider hours, clash checks, and SMS reminders the day before
- A daily check-in list and visit billing
- Clinical records with tools for each kind of practice (see below), printable documents, and a clinical history on each patient
- Claim checks, CSV or print export, and status tracking through payment or rejection
- Remittance import with automatic matching, a control-total check, duplicate-file protection, and an exceptions queue
- Debtor age analysis for patients and medical aids, printable patient statements, and an accountant journal export
- Shortfall invoices and SMS reminders queued for Meerkat Messenger
- Taking payment on any invoice by cash, card, EFT, mobile money or cheque, with numbered receipts, change due and part payments
- Counter sales of stock with VAT, printed as tax invoices when the practice is VAT registered
- A day-end cash-up (expected against counted cash, over or short with a reason, cash banked) and a cash book with running cash and bank balances
- Supplier bills, petty cash and running costs by category, with the VAT to claim back and what is owed to each supplier
- Stock control for every kind of practice: items with reorder levels, batches and expiry, earliest-expiry-first issue, use in the practice, write-offs, stock counts and a movement history
- Purchase orders to suppliers, one-click reorders for everything running low, and goods received that book the stock and the supplier's bill together
- Medicine and consumables given during a visit come off the practice's stock (earliest expiry first) and can be billed on the visit or claim; removing a billed item restocks it
- Double-entry accounts built from the practice's own records: chart of accounts, general ledger with drill-down, trial balance, income statement, balance sheet, manual journals with reversal, fixed assets with monthly depreciation, bank statement import and reconciliation, aged creditors, a provisional tax estimate, the VAT summary for the two-monthly NamRA return, and closing the books up to a date
- Branding: upload a logo and choose colours at sign-up or later under Practice → Look and feel (10 colour combinations or your own, dark, light or coloured sidebar, corner style). The whole app takes on the practice colours
- Document design under Practice → Documents: 10 templates for invoices, quotes, statements, receipts, prescriptions and purchase orders, with accent colour, typeface, logo size, footer, banking details, and notes per document, previewed live with example figures
- Customisation: your own fields on patients, visits and stock items; your own clinical forms; switching clinical tools on or off; and "Other…" to add your own stock and expense categories
- Patient import from a previous system, and code-release import for licensed tariff, ICD-10, and NAPPI files
- Reports, an audit log, and versioned rules for a platform admin

### Clinical tools by kind of practice

The type of practice is chosen when the practice registers and is fixed after that: a clinic is registered as a clinic, a dental practice as dental, and so on. It decides which providers can be added (a clinic adds GPs and specialists, a dental practice adds dentists) and which tools each visit shows. A practice with more than one discipline registers each one separately. If a practice registered as the wrong type, a platform admin corrects it from the Practices list, with a reason that goes into the audit log.

Disciplines not in the list register as **Other discipline** and name it (for example chiropractic or dietetics). They start with notes, vitals, sick notes and letters, and build the forms they need under Practice → Customise. Any practice can switch extra tools on there.

| Kind | Tools |
| --- | --- |
| Clinic | Vitals with BMI, consultation notes (SOAP), prescriptions, sick notes, letters |
| Dental | FDI tooth chart, treatment plans and quotes (can be built from the chart), notes, prescriptions, sick notes |
| Optometry | Refraction and spectacle prescriptions, pressures and PD, notes, letters |
| Radiology | Imaging reports (study, history, technique, findings, impression), letters |
| Pathology | Results with reference ranges, high and low flags and ready-made panels, letters |
| Physiotherapy | Session notes with pain scores before and after, notes, sick notes, letters |
| Specialist | Notes, vitals, prescriptions, sick notes, letters to the referring doctor |
| Other discipline | Notes, vitals, sick notes, letters, plus the practice's own forms |

Only doctors and practice admins write clinical records. Reception can view and print them. A saved record cannot be edited. A correction creates a new version, and the old one is kept, marked as superseded. Prescriptions, sick notes, quotes, spectacle prescriptions, reports, results and letters print on the practice letterhead with the provider's details.

Direct administrator connections are listed as later channels. Rejected-claim explanations use a rules template unless `ANTHROPIC_API_KEY` is set on the Convex deployment. A person still has to save any change.

## Competitive benchmark and Namibian switch roadmap

### Working with a MediSwitch submission today

1. In **Visits**, add or edit the diagnoses on each service. Run claim checks. An edit to a service reopens its checks before staff can record a submission.
2. Once a ready claim has been submitted through the practice’s existing MediSwitch-enabled software, select **MediSwitch (submitted externally)** on the claim, enter the supplied reference, and choose **Record external submission**. The claims desk can find the latest receipt by reference.
3. In **History**, a secretary or practice administrator can download the JSON saved for that attempt. The file uses Meerkat’s own `meerkat.practice-claim` version 1 format with the recorded time, channel, receipt, provider, fund membership, stable service-line IDs, diagnoses in order, and amounts in NAD cents. A later correction creates another attempt and preserves the earlier file. Snapshots are available for submissions recorded from this release onward.

For direct MediSwitch delivery, the next partner milestone is to map this practice data to their approved transaction profile, send synthetic cases to their test endpoint, and correlate acknowledgements and rejection responses with individual attempts. The public Namibian site describes pre-delivery validation and lists its software-vendor and support contacts. [MediSwitch Namibia](https://www.mediswitchnamibia.com/)

### Capability comparison

**7 December 2026.** Meerkat can demonstrate a practice preparing and checking a claim, recording its submission outside Meerkat, following up a rejection, and posting a payment. Staff can record external submissions via CSV, print/PDF, e-Doc, or existing MediSwitch-enabled software. The number of implemented direct administrator connections is **zero**. This is a capability comparison of the repository against published vendor material. Competitor usability, latency, pricing, and rejection rates were not independently measured.

| Practice or provider task | Published benchmark | Meerkat today |
| --- | --- | --- |
| Run reception and accounts | Health Focus Eminance connects appointment scheduling, patient records, stock, billing, and reporting. Health Focus reports installations in Namibia. [Eminance overview](https://orion.co.za/overview) · [Regional installations](https://healthfocus.co.za/about_us) | Patient register, appointment diary with provider hours and clash checks, daily check-in, visits, specialty worklists, invoices, debtors, statements, and reports. Patients can be imported from a previous system. |
| Submit from an existing PMS | Eminance integrates with clearing houses and lets staff act on returned feedback. MediSwitch Namibia lists Health Focus/Eminance among its accredited software vendors. [Health Focus claims workflow](https://www.healthfocus.co.za/how_to_automate_claims) · [Namibian vendor list](https://www.mediswitchnamibia.com/software_vendors.php) | The Meerkat UI prepares claims from its own visits. A vendor cannot yet send a claim from its own PMS and receive a correlated response. [Claim functions](convex/claims.ts) |
| Verify cover and follow a claim | MediSwitch Namibia publishes pre-delivery checking, delivery, and a provider portal. Altron describes member and benefit enquiries, scheme responses, and reversals for SwitchOn. Confirm each transaction type with each Namibian destination. [Local service](https://www.mediswitchnamibia.com/) · [SwitchOn](https://healthtech.altron.com/product-switchon) | Fund details, local checks, staff-recorded statuses, corrections, and a claim timeline. Live eligibility, benefit quotes, administrator acknowledgements, and electronic reversals are gaps. [Claim record](app/%28workspace%29/claims/%5Bid%5D/page.tsx) |
| Reconcile and investigate | Altron describes WEBDesk enrolment for electronic remittance advice (eRA) by administrator. Its terms distinguish remittance delivery from checking actual deposits. [WEBDesk enrolment](https://healthtech.altron.com/faq) · [eRA terms, section 10](https://webdesk.mediswitch.co.za/register?type=non_pharm&what=tandcs) | Staff import remittance files. Lines match by claim reference or by member number and service date, a control total must agree, a repeated file is refused, and uncertain lines wait in an exceptions queue. A practice admin can view the latest 200 audit events. The report CSV is a summary. Debtor age analysis and an accountant journal export are available. Automatic eRA retrieval from administrators and a scoped audit download remain gaps. [Payments](convex/payments.ts) · [Audit query](convex/reports.ts) |

### Four engines for a future switch

| Engine | Starting point | Build and prove before enabling a live destination |
| --- | --- | --- |
| **1. Protocol and translator gateway** | The internal visit/claim model and staff export are useful inputs. There is no external PMS claim intake contract. | Agree a versioned REST/JSON claim envelope with one PMS vendor. Preserve external practice, claim, line, and attempt IDs. Implement one legacy adapter against the partner's signed-off examples. EDIFACT, MediSwitch XML, and SwitchOn profiles are candidates pending the actual specification and usage rights. **Pass:** equivalent JSON and legacy fixtures yield identical claim lines and totals, unsupported fields get an explicit result, and replaying the same request returns its original receipt without another submission. |
| **2. Pre-submission scrubbing** | The pilot checks number shape, membership fields, sample tariff/diagnosis lookups, dates, and amounts. Each practice service line supports one primary and up to nine ordered secondary diagnoses. Checks apply the sample codes' active flag and effective start dates. [Checks](convex/lib/checks.ts) · [Schema](convex/schema.ts) | Obtain the applicable PCNS provider information, ICD-10 MIT release, Namibian NAPPI file, and fund rules with usage rights. Check registration and scope, code validity on the service date, and applicable age and sex restrictions against those releases. Preserve rule version, line, reason code, and warning/error level on each submission. **Pass:** approved positive, negative, boundary-date, and multi-diagnosis fixtures produce the expected findings and no silent code loss. |
| **3. Administrator routing and isolation** | Records have practice IDs and role checks. A fund’s administrator label does not establish an authorised endpoint or a cryptographic boundary. [Access helpers](convex/lib/auth.ts) · [Pilot fund mappings](convex/lib/reference.ts) | Maintain a versioned route directory by fund, transaction type, and effective date. Confirm Methealth, Prosperity, and Medscheme routes separately. Bind authenticated senders to authorised practice/destination pairs, use separate administrator credentials and encryption keys, and isolate queues, stored payloads, and audit access. Persist send attempts and acknowledgements. **Pass:** isolation tests cover reads, writes, retries, and downloads across two tenants. Ambiguous routes stop in a review queue. A timeout and retry produce one accepted transaction with a traceable receipt. |
| **4. Provider portal and eRA** | The claims desk, rejection history, reports, and payment matching give staff a familiar place to work. | Label events by source and time. Distinguish local validation, transmission, administrator receipt, adjudication, and funds received. Enrol practices per destination, ingest authenticated remittances, match claim and line references, queue exceptions, and export scoped audit and reconciliation files. **Pass:** a partial payment, adjustment, reversal, unknown reference, and duplicate file reconcile to the partner control total or a named exception. Re-import posts no duplicate payment. Authorised staff can trace each allocation to the source file and claim attempt. |

Two Namibian details materially affect the design:

- **Preserve diagnosis structure at intake.** NAMAF Circular 8 describes one primary and up to nine secondary diagnoses per PMS line and a different hospital header structure. Meerkat preserves the PMS line structure in the visit, claim printout, CSV, and submission JSON. Hospital header diagnoses still need a dedicated intake profile. Use the applicable partner profile and confirmed enforcement date when deciding which findings block transmission. NAMAF separately describes provider numbering and scope of practice, and reports the delivery of a Namibia NAPPI product and price file. [NAMAF Circular 8](https://namaf.org.na/icd-10-update/circular-no-8-of-2025/) · [PCNS](https://namaf.org.na/pcns/) · [NAMAF Insights, p. 16](https://namaf.org.na/wp-content/uploads/2026/09/NAMAF-INSIGHTS-SECOND-ADDITION-SEP-2026_compressed.pdf#page=19)
- **Keep routing history.** Namibia Health Plan instructed switching partners to change the destination for NHP claims for its April 2026 managed-care transition. A route change must be able to take effect without changing the recorded destination of an earlier submission. [NHP provider notice, 5 March 2026](https://nhp.com.na/uploads/documents/Managed%20Care%20Transition%20-%20Healthcare%20Providers-050326-090942.pdf)

### Measured Meerkat baseline

On 7 December 2026, headless Chromium ran three tasks in the fictional Windhoek practice using the secretary account and the local production build. Each task started on the loaded desktop dashboard. After one warm-up per task, five runs per task completed with zero uncaught page errors. A search shortcut, one text entry, and one result selection count as three actions.

| Task and completion condition | Staff actions | Median automated elapsed time | Observed range |
| --- | ---: | ---: | ---: |
| Find Frieda using workspace search and open the matching patient record | 3 | 284 ms | 247–441 ms |
| Open a rejected claim from the dashboard and see its history and rejection explanation control | 1 | 92 ms | 72–161 ms |
| Open Reports, export the default report and verify that the downloaded CSV contains its income section | 2 | 234 ms | 203–248 ms |

These elapsed times include browser interaction and response rendering on localhost. They exclude sign-in, human reading and typing time, WAN latency, and external adjudication. A separate run against local Convex measured median query times of **5.2 ms** for patient search plus detail, **4.6 ms** for the rejected claims list plus detail, and **2.0 ms** for the report summary. Each had one warm-up and five measured runs. The sample supports a repeatable demo comparison only.

The pilot scrubber returned the expected findings and severities in **31 of 31 synthetic cases**, exercising **all 18 configured rules**. Six additional entry checks cover ordering, normalization, duplicate diagnoses, blank entries, and the nine-code limit. Cases included inactive and unknown diagnosis codes, a repeated tariff, an impossible service date, the 90/91 and 120/121-day pilot window boundaries, and a one-cent difference at the advisory tariff threshold. A claim with invented 13-digit provider and practice identifiers also passed. That result shows exactly where a PCNS registration lookup would add coverage. Administrator acceptance and rejection-rate improvement still require destination test results.

To reproduce the rule and query checks, use Node 22.18 or newer. The first command runs offline. The second uses the seeded local demo backend with its demo authenticator hint enabled, signs in and out, and reads existing records. Supply the local Convex port as the final argument if it differs from 3212.

```sh
node scripts/benchmark-claim-checks.mjs
node scripts/benchmark-demo-queries.mjs 3212
```

With the local production preview running, Playwright available to Node, and its Chromium browser installed, run `node scripts/benchmark-demo-browser.mjs 3000` to repeat the desktop tasks. Use your preview port in place of 3000. Set `BENCHMARK_CHROMIUM` if using a separately installed Chromium executable.

### First pilot and comparison measures

Start with **one external PMS, one practice, one administrator, and one agreed claim profile**. The partner evidence needed is an interface specification, code releases, test credentials, expected acknowledgements, and a sample remittance with agreed totals. First demonstrate an accepted claim and a rejected claim corrected in the originating PMS. Then replay a submission and a remittance, check isolation with a second test tenant, and reconcile the payment to its source. Add destinations individually after their acceptance tests pass.

For a fair comparison, use the same synthetic cases, staff tasks, and destination for each product. Record the software version, operating period, sample size, and source of every timestamp. Suggested measures are staff time and steps from visit to accepted claim, first-pass administrator acceptance (accepted first attempts / first attempts with a final response), acknowledgement latency (median and 95th percentile), and eRA auto-match rate (automatically allocated lines / all remittance lines). Report pending responses and unresolved amounts separately. Require zero duplicate financial postings and zero cross-tenant disclosures in the pilot fixtures. These are proposed tests, not measured competitor results.
