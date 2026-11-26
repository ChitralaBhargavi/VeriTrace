# VeriTrace

VeriTrace is a single web platform for product sustainability information, supporting evidence, independent verification and QR-based public traceability. Organization Admins, Suppliers, Third-Party Verifiers and Sustainability Managers use separate role-specific workspaces backed by one Express API and MongoDB database. A user's saved MongoDB role is the workspace context; this application does not maintain a separate workspace or workspace-membership collection.

## Problem statement

Product sustainability information can be difficult to review and verify when product details, supplier evidence and verification decisions are disconnected. VeriTrace keeps those records together and gives each participant access appropriate to their responsibilities.

## Objectives

- Maintain product, supplier, sustainability-claim and evidence records in one application.
- Require Organization Admin approval before a public Supplier registration can access its workspace.
- Keep independent verification decisions separate from supplier and administrative workflows.
- Give Sustainability Managers read-only access to published product and verification information.
- Provide public QR verification for products currently accepted by a Third-Party Verifier.

## Implemented features

- Responsive landing page, role selection and login, plus role-specific public registration for Sustainability Managers, Suppliers and Third-Party Verifiers.
- JWT authentication, bcrypt password hashing, account approval status checks and role-protected API and Angular routes.
- Organization Admin dashboard, searchable and filterable Supplier/Verifier application review, private document viewing, approval/rejection with review notes, email-delivery status, account controls, product monitoring and activity log.
- Supplier company profile, draft product editing, sustainability claims, private supporting-document uploads, submission, revision and resubmission.
- Admin-managed verification-claim queue and assignment to approved Third-Party Verifiers; assigned-only claim review, protected evidence access, recorded decisions and recipient-scoped persistent notifications.
- Read-only Sustainability Manager dashboard, searchable/status-filtered catalogue, product details and protected document viewing.
- QR identifiers generated only for accepted products, authorized QR image retrieval, public verification pages and privacy-minimal public lookup scan events.
- Role-protected interactive analytics for Admin, Supplier, Verifier and Sustainability Manager dashboards, including status, category, supplier, activity and claim comparisons. Supplier results are scoped to the signed-in supplier; Manager analytics are read-only.
- Supplier-entered carbon activity and supporting evidence across production, electricity, fuels, materials, transportation, waste and water. Drafts support incomplete information; final save validates entered values and attaches the assessment to its product without calculating emissions.
- Independent verifier review of supplier-entered carbon data and evidence. No emission factors, Scope calculations, estimated emissions or calculation-based completion rules are used in the Supplier assessment workflow.

Analytics filters support date range, product category, verification status and supplier (where appropriate). Chart points and segments expose numerical values and comparison details on hover or keyboard focus.
- Backend health endpoint at `GET /api/health`.

Supplier account applications and their private documents are stored separately from product evidence. Suppliers and Third-Party Verifiers cannot access protected workspaces until an Organization Admin approves the application. Sustainable Managers may register and access their workspace without this approval workflow. Carbon Assessments are information-entry and evidence records only; verifier decisions remain separate.

## User roles and responsibilities

| Role | Main responsibilities | Restrictions |
|---|---|---|
| Organization Admin | Review Supplier and Third-Party Verifier applications and documents, approve/reject requests, provision accounts, manage access and monitor products/activity. | Cannot make product or claim verification decisions. |
| Supplier | Maintain company profile, create/edit drafts, provide claims and documents, submit and resubmit products, view remarks and eligible QR information. | Cannot approve claims/products or alter verification status. |
| Third-Party Verifier | Review claims assigned to their account, inspect supplier evidence, record a decision and inspect decision history. | Cannot manage platform users or registrations, and cannot access claims assigned to another verifier. |
| Sustainability Manager | Browse published products, claims, verification outcomes, supporting documents and public QR information; use camera/manual QR scanning. | Read-only: cannot create or change products, claims or decisions. |

Public registration supports all three non-admin roles. Supplier and Third-Party Verifier access is pending until Admin approval. Sustainable Managers are active after registration. Organization Admin accounts remain provisioned separately.

## Technology stack

- **Frontend:** Angular 21, TypeScript, HTML, SCSS, Angular Router and RxJS.
- **Backend:** Node.js, Express 4, TypeScript and REST APIs.
- **Database:** MongoDB with Mongoose.
- **Identity and access:** JWT bearer tokens, bcrypt password hashes and role middleware/route guards.
- **Documents and QR:** private filesystem document storage, `qrcode` PNG generation and `@zxing/browser` camera scanning.
- **Carbon assessment:** validated supplier activity entry, private evidence references, product attachment and independent verifier review; no emission calculations.

## Architecture

```text
Angular browser application (http://localhost:4200)
  ├─ role workspaces, routes/guards, API services and JWT interceptor
  └─ REST requests to http://localhost:5000/api in development, /api in production
          │
          ▼
Express/TypeScript API
  ├─ routes → controllers → services → Mongoose models
  ├─ authentication, role checks, validation and protected document access
  └─ MongoDB (default: veritrace database)
```

The public verification route (`/verify/:publicId`) does not require login. Each public API lookup checks the current product status and accepted verification record before returning a restricted response. Supplier evidence is never returned by the public endpoint. Uploaded files are stored under `backend/private-uploads/` and are served through role-protected download routes, except for an accepted product image specifically exposed through the public image endpoint. Sign-in resolves the account's role from MongoDB and routes to that role's workspace; role middleware and guards continue to restrict protected APIs and routes.

## Database overview

The operational records and relationships are:

- **User:** login identity, bcrypt password hash, role, account status and optional company name.
- **Workspace access:** represented by the single persisted User role and account status; there is no separate workspace ID or membership record to become stale.
- **SupplierCompanyProfile:** one company profile per Supplier user.
- **Product:** belongs to a Supplier user; contains product/manufacturing details, status and optional QR metadata.
- **SustainabilityClaim:** belongs to a Supplier and Product; holds a claim status and append-only claim decision history.
- **UploadedDocument:** belongs to a Supplier and Product, and optionally a claim; stores private product evidence metadata.
- **RegistrationApplication:** stores submitted Supplier/Verifier profile information, review status, reviewer/timestamp, rejection reason and email delivery status.
- **RegistrationDocument:** privately stores the applicant's original filename, storage key, MIME type, size, category and upload timestamp.
- **VerificationRecord:** a decision snapshot linked to a Product, Supplier and Verifier, including claim decisions, remarks and timestamps.
- **AdminActivity:** registration and account-management events, with optional actor/target user references.
- **QRScanEvent:** Product reference, public QR identifier and scan timestamp; does not store scanner identity or IP address.
- **CarbonAssessment:** product-linked supplier activity data, evidence references and separate verifier review history; it contains no emission calculation requirement.
- **CarbonAssessmentDraft:** supplier-scoped partial form data, kept separate from the attached assessment until final validation succeeds.

The code also declares `Supplier` and `Notification` schemas, but there are no active Supplier/Notification workflows or API endpoints using them yet. Mongoose creates collections as their models are used; the operational collections above are the records currently written by the implemented workflows.

## Installation

Requirements: Node.js 20 or newer, npm and a reachable MongoDB instance.

From the project root, install each package set:

```powershell
npm --prefix frontend install
npm --prefix backend install
```

Create the backend environment file:

```powershell
Copy-Item backend\.env.example backend\.env
```

Edit `backend\.env` for your local environment:

| Variable | Purpose |
|---|---|
| `MONGODB_URI` | MongoDB connection string, for example `mongodb://127.0.0.1:27017/veritrace`. |
| `JWT_SECRET` | Private signing secret of at least 32 characters. Replace the example value. |
| `ADMIN_FULL_NAME` | Name for the initial Organization Admin account. |
| `ADMIN_EMAIL` | Email for the initial Organization Admin account. |
| `ADMIN_PASSWORD` | Initial Admin password; the seed command requires at least 12 characters. |
| `PORT` | Backend port; defaults to `5000`. |
| `PUBLIC_APP_URL` | Public frontend origin used in QR links; defaults to `http://localhost:4200`. |
| `SMTP_HOST` | SMTP server hostname for application decision emails. Leave blank to disable outbound email. |
| `SMTP_PORT` | SMTP port; defaults to `587`. |
| `SMTP_SECURE` | Set to `true` for implicit TLS (typically port 465); otherwise STARTTLS is used where supported. |
| `SMTP_USER` / `SMTP_PASSWORD` | SMTP credentials. Keep these only in the backend environment; never put them in Angular configuration. |
| `SMTP_FROM` | Sender display name/address; defaults to `VeriTrace <no-reply@example.com>`. |
| `DEMO_LOGIN_ENABLED` | Set to `true` for the local demo credentials endpoint. It is disabled when `NODE_ENV=production`. |
| `DEMO_ADMIN_PASSWORD` | Local demo Organization Admin password (minimum 12 characters). |
| `DEMO_SUPPLIER_PASSWORD` | Local demo Supplier password (minimum 12 characters). |
| `DEMO_VERIFIER_PASSWORD` | Local demo Third-Party Verifier password (minimum 12 characters). |
| `DEMO_MANAGER_PASSWORD` | Local demo Sustainability Manager password (minimum 12 characters). |

Do not commit `backend\.env` or use demo accounts outside local development and academic demonstrations. Configure four unique demo passwords in that ignored local file; password values are not compiled into the Angular application. The login page retrieves them from `GET /api/auth/demo-credentials` only when `DEMO_LOGIN_ENABLED=true` and the backend is not running with `NODE_ENV=production`. Production Angular builds use the relative `/api` path and require a same-origin API reverse proxy. The Angular development server defaults to port `4200`. When SMTP variables are missing, approval/rejection still changes the persisted application/account status, the API reports `emailStatus: NOT_CONFIGURED`, and the Admin review view shows that no email was sent. SMTP delivery failures are reported and saved as `FAILED`; they are not shown as successful delivery.

## Initialize the first Organization Admin

With MongoDB available and `backend\.env` configured, run:

```powershell
npm run seed:admin
```

The command creates one approved Organization Admin using the configured credentials. It does not create another Admin if one already exists and does not change an existing account.

## Demo logins

The local demo account emails are:

| Role | Email |
|---|---|
| Organization Admin | `admin@veritrace.demo` |
| Supplier | `supplier@veritrace.demo` |
| Third-Party Verifier | `verifier@veritrace.demo` |
| Sustainability Manager | `manager@veritrace.demo` |

Set `DEMO_LOGIN_ENABLED=true` and set a separate `DEMO_*_PASSWORD` of at least 12 characters for each role in `backend\.env`. Then run:

```powershell
npm run seed
```

The script safely upserts these four users with their existing role values, bcrypt-hashed passwords and approved account status. The User schema has no `ACTIVE` status: `APPROVED` is the existing active/login-enabled state, including for the Supplier. It also creates six prototype products covering pending, under-review, accepted, rejected and revision-required states. The demo Supplier profile is GreenLeaf Manufacturing Pvt. Ltd. at the Hyderabad, Telangana location. Other fictional supplier accounts are disabled and cannot log in. Prototype claims and records are explicitly labelled as demo data; placeholder PDFs are not evidence. Accepted prototype products receive QR identifiers through the existing verifier decision service, with a public disclaimer that the decision is simulated and not a real-world verification. Re-running the command avoids duplicate records and preserves existing verifier-reviewed carbon assessments.

The same `npm run seed` command seeds prototype product and document records for local demonstrations. Sample and historical records may remain in MongoDB, but they are not inputs to calculations in the Supplier Carbon Assessment workflow. Private files are stored under `backend/private-uploads/`. The login page's **Demo Accounts** section fills the matching email/password only after a role is selected; the existing Login button then calls `POST /api/auth/login` and stores the real JWT through the existing AuthService. Demo credentials are never served when `NODE_ENV=production`, even if the feature flag is set.

For registration, select a role on `/register`. A Sustainable Manager needs only an email and password and can sign in after registration. Supplier and Third-Party Verifier applicants submit their role-specific details and at least one valid PDF/JPG/JPEG/PNG supporting document (5 MB each, up to 12 files total); further documents and accreditation details are optional. Their accounts stay pending until an Organization Admin reviews them. On `/admin/registrations`, an Admin can filter applications by status and role, inspect submitted fields, download private files, add an internal note, approve, or reject with a mandatory reason. After approval, the user keeps the originally registered role and signs in with the same email and password. SMTP notifications require the backend SMTP settings above.

For a product, **Save Draft** persists incomplete Carbon Assessment form data without attaching it. **Save & Attach to Product** validates required production information and any entered activity rows, upserts the product's single assessment, preserves evidence references and attaches it. Carbon save/attach does not depend on emission factors or CO₂e calculations. Product submission continues to enforce the existing product/evidence requirements, and reviewers inspect the submitted supplier-entered values and evidence.

Eligible products are submitted through `POST /api/supplier/products/:productId/verification-claims`. The product retains the exact linked claim ID. Admins review `/admin/verification-requests` and assign an active, approved verifier; suppliers can track decisions at `/supplier/verification-claims`. Verifiers use `/verifier/claims` to access only claims assigned to their account, start a review, retrieve claim-scoped evidence and record a verification or rejection. Claim-linked products are excluded from legacy unassigned product, assessment, and evidence-review APIs. Claim lifecycle changes create persistent notifications, available at each role's `/notifications` page.

## Run locally

Start the backend and frontend in separate terminals from the project root:

```powershell
npm run backend
```

```powershell
npm run frontend
```

Open `http://localhost:4200`. The API listens at `http://localhost:5000`; check `http://localhost:5000/api/health`. Angular development services use the configured `http://localhost:5000/api` base URL. This health endpoint indicates that the API process is responding; the backend logs successful MongoDB connection separately. The API does not begin listening when its initial database connection fails. Mongoose/its MongoDB driver handles reconnects after an established connection is interrupted; there is no application-level retry loop or outage recovery dashboard.

## API overview

All API paths are prefixed with `/api`. Protected routes require `Authorization: Bearer <JWT>` and enforce the role shown below.

| Area | Main endpoints |
|---|---|
| Health | `GET /health` |
| Authentication | `POST /auth/register` (multipart/form-data for Supplier/Verifier details and documents; JSON or multipart for Sustainable Managers), `POST /auth/login`, `GET /auth/protected`, development-only `GET /auth/demo-credentials` |
| Admin | `GET /admin/dashboard`, `GET /admin/users`, `GET /admin/registrations?status=&role=&search=`, `GET /admin/registrations/:userId`, secure `GET /admin/registrations/:userId/documents/:documentId`, `PATCH /admin/users/:userId/approve`, `PATCH /admin/users/:userId/reject` (mandatory `rejectionReason`), `PATCH /admin/users/:userId/status`, `POST /admin/users`, `GET /admin/products`, `GET /admin/activity` |
| Supplier | `GET/PUT /supplier/profile`, `GET /supplier/dashboard`, `GET/POST /supplier/products`, `GET/PUT/DELETE /supplier/products/:productId`, `POST /supplier/products/:productId/submit`, `POST /supplier/products/:productId/claims`, `PUT/DELETE /supplier/products/:productId/claims/:claimId`, product document upload/list/delete routes under `/supplier/products/:productId/documents` and protected downloads at `/supplier/documents/:documentId` |
| Verifier | `GET /verifier/dashboard`, `GET /verifier/products`, `GET /verifier/products/:productId`, `POST /verifier/products/:productId/start-review`, `PATCH /verifier/products/:productId/claims/:claimId/decision`, `POST /verifier/products/:productId/decision`, `GET /verifier/history`, `GET /verifier/history/:recordId`, `GET /verifier/documents/:documentId` |
| Carbon assessment | Supplier `GET/PUT /supplier/products/:productId/carbon` (`saveMode: "DRAFT"` saves partial data; default or `"ATTACH"` validates and attaches); verifier `GET /verifier/products/:productId/carbon` and `POST /verifier/products/:productId/carbon/decision` |
| Sustainability Manager | Read-only `GET /manager/dashboard`, `GET /manager/products`, `GET /manager/products/:productId` and `GET /manager/documents/:documentId` |
| Role analytics | `GET /admin/analytics`, `GET /supplier/analytics`, `GET /verifier/analytics`, `GET /manager/analytics`; each endpoint is restricted to that role, and Supplier analytics only includes that supplier's own records |
| QR and public verification | Authenticated `GET /qr/products/:productId` and `/qr/products/:productId/image`; public `GET /public/products/:publicId` and `/public/products/:publicId/image` |

The Supplier, Verifier, Manager and Admin APIs do not grant the Manager write access. QR eligibility is checked against the current accepted Product status on each public request; public lookup returns only approved product/claim information and a limited verifier summary. Assessment evidence and private applicant documents are never returned by public lookup APIs.

## Testing and builds

Run the backend type-check, backend production build and Angular production build:

```powershell
npm run check:backend
npm --prefix backend run build
npm run build:frontend
```

The database-backed workflow suites are:

```powershell
npm run test:auth
npm run test:supplier
npm run test:verifier
npm run test:manager
npm run test:qr
npm run test:e2e
```

Use a **disposable test database**, never the demonstration or production database. The Supplier, Verifier, Manager and QR suites require database names containing `phase4-test`, `phase5-test`, `phase6-test` and `phase7-test`, respectively; they clean up their test database. The end-to-end suite requires a database name containing `phase8-test` and drops it when complete.

The authentication/Admin suite needs MongoDB, an approved seeded Admin, and a running backend using the same environment. Set `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `API_URL` for the test process. If using a dedicated auth test database, set `TEST_DROP_DATABASE=true` so the script drops it when finished. Do not start the test API against your demonstration database if you intend to use that option.

The database-backed end-to-end suite exercises Supplier and Verifier applications, private file access, approval/rejection, pending-account login denial, direct Manager registration, Carbon Assessment draft persistence, validation, dynamic rows, evidence-preserving submission and verifier review. Interactive analytics integration checks are available through `npm run test:demo`, which checks role-scoped analytics access with demo logins. No Angular component/unit spec files are currently present.

The backend uses a patched SMTP library version; `npm --prefix backend audit` reported zero vulnerabilities after the upgrade. Frontend development tooling may report advisories in transitive packages; no forced Angular major-version upgrade is applied.

## Demonstration workflow

1. Register a Sustainable Manager and sign in immediately, or submit a Supplier/Third-Party Verifier application with supporting documents.
2. Sign in as Organization Admin, filter User Approval Requests, inspect/download applicant documents, and approve or reject with a reason.
3. If SMTP is configured, verify the decision email; otherwise confirm the UI/API reports `NOT_CONFIGURED`.
4. Sign in as the approved Supplier, create a Product, add claims and supporting evidence, and enter the seven Carbon Assessment sections.
5. Save an incomplete draft, reopen it to confirm persistence, complete required fields and use Save & Attach to Product.
6. Submit the product when the existing submission/evidence requirements are met. The verifier reviews supplier-entered fields/documents and makes decisions manually; no carbon calculation is performed.
7. After acceptance, retrieve the QR from the authorized Product details view. Open its public `/verify/:publicId` URL or use the Sustainability Manager QR scanner.

The `seed:admin` command initializes the first Admin; public registration handles the other three roles.

## Known limitations and validation boundaries

- Existing synthetic/legacy demo records are retained for compatibility and must not be used for external sustainability claims. The current Supplier Carbon Assessment workflow does not calculate emissions or use emission factors.
- SMTP delivery was not testable in this environment because SMTP credentials/provider settings are not configured. Applications correctly report `NOT_CONFIGURED`; real delivery requires the documented backend environment variables.
- QR scan events are persisted, but no scan analytics endpoint or dashboard is provided.
- Uploaded evidence uses the backend's local private filesystem. Production deployments need a persistent private storage location and operational backups.
- Camera scanning requires a camera-capable device, browser permission and a secure context (localhost is allowed by browsers). The Manager scanner also accepts PNG/JPEG QR images up to 5 MB and retains manual URL/identifier entry as a fallback.
- MongoDB reconnection is provided by Mongoose/the MongoDB driver after a successful connection; outage behavior was not fault-injected in the Phase 8 environment.
- Camera start/stop controls, invalid/manual QR input, accepted-product manual navigation, Manager login/dashboard/catalogue search and filtering, product details and public-information privacy were smoke-tested in a browser. The browser provided a camera stream, but no physical-camera scan or permission-denial/unavailable-device scenario was validated.
- There is no automated Angular unit/component test suite. Browser smoke testing supplements the database-backed API integration tests but is not a full multi-browser test suite.
