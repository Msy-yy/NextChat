# Unitree Support · English portal

**Unitree Support has moved to [Msy-yy/Msy-yy-unitree-support](https://github.com/Msy-yy/Msy-yy-unitree-support).** Open support pull requests in the [standalone repository](https://github.com/Msy-yy/Msy-yy-unitree-support/blob/main/CONTRIBUTING.md). This copy is retained for reference. Production now follows the new repository’s `main` branch.

[中文使用与运维说明](./USAGE.zh-CN.md) · [Customer portal](https://unitree-support.vercel.app/)

Pushes and merges to `main` in the Git repository connected to Vercel trigger production builds. Check the connected repository in Vercel before submitting changes. Preserve `team-testing` for restricted previews. Live customer content is loaded from PostgreSQL. This source tree contains no private knowledge base, team passphrase or production credentials.

Run this app from `support/`. The repository root still runs the original NextChat application. This separate Next.js entry point reuses NextChat's chat cancellation controller and adapts its client-side image handling. Its server handles all knowledge access so the customer bundle never needs administrator credentials or the internal library.

**In preview mode, use fictional data only.** The included procedures describe a simulated mobile app. Never use them to operate or repair hardware. This preview contains no customer documents or live contact destinations.

## Local setup

Use Node.js 24 and npm. From the repository root run the following commands.

```sh
cd support
npm ci
cp .env.example .env.local
```

Set `ADMIN_PASSWORD` and a separate, stable `SESSION_SECRET` in the copied file. Generate each value independently with `openssl rand -hex 32`. Keep the file private. An empty password disables admin login. Then run `npm run dev`.

Open [the customer page](http://localhost:3000/) and [the admin console](http://localhost:3000/admin) in separate tabs. No account is needed for chat. To check the production build locally, stop the development server and run the following commands.

```sh
npm test
npm run typecheck
npm run build
npm start
```

The development and build scripts copy the English OCR and PDF workers from npm into an ignored local directory. Use a modern browser on localhost or HTTPS.

## Try a support session

| Enter in a new chat | Expected result |
| --- | --- |
| `How do I upload logs?` | Choose a model, then Device logs or App logs. Open the illustrated guide alongside chat on desktop or in the mobile panel. |
| `Go2 won't connect` | Select the affected connection. Walk through the checkpoints or choose Still unresolved. |
| `G1 DEMO-104` | Match the sample error. A clear English screenshot containing the same text also works. Check the extracted text before sending. |
| `R1 DEMO-999` | Offer human support and log a redacted issue in the admin console. |

Contact support displays Email, WhatsApp, WeChat and Support ticket. All four start disconnected. An administrator can configure a mail address, international number, WeChat ID and HTTPS portal under **Contact channels**. Customers initiate contact. The app never sends messages or opens tickets automatically.

## Publish a sample guide

1. Open **Documents** and download [Sample SOPs](./public/sample-sops.txt). Select **Import document**, choose that file and preview its two sections.
2. Set visibility to **Public after publishing** and import the drafts. Internal is the default. Check the source, product assignments, warning, steps and visibility. Adjust either guide in **Guides** and save changes.
3. In a new customer chat, `R1 DEMO-317` should still return a handoff. In **Guides**, select the activity report draft, **Mark reviewed**, then **Publish**. Each action requires confirmation.
4. Ask `R1 DEMO-317` in a new chat to see the newly published steps. Select **Unpublish**, then repeat the query to verify withdrawal. In **Unresolved issues**, review the grouped reports.
5. Editing a published public guide creates a draft while the previous release stays available. Marking it internal revokes public access. Restoring a prior revision always creates a new draft for review.

The document importer supports text PDFs, DOCX, Markdown, TXT and pasted text. Use one `#` heading per problem, supported product names or IDs in `Products`, optional `Keywords`, `Code`, `Summary`, `Warning`, and numbered steps. The importer retains extracted text, source name and section in the private workspace. It does not archive the original binary or extract embedded images. Add step images in the editor. Scans need text extraction beforehand. Import at most 50 sections or 350,000 characters per batch.

## Deployment and storage

- **Vercel** · Choose Next.js, set the Root Directory to `support` and Node.js to 24.x. Use the default npm build. Set the two private environment variables above in Preview. Leave `APP_ORIGIN` blank for changing preview URLs. Use a dedicated `DATABASE_URL` pointing at a managed PostgreSQL database for shared persistence. Never put credentials in variables prefixed with `NEXT_PUBLIC_`.
- **Temporary Vercel sessions** · Without a database URL, Vercel uses SQLite in the instance's temporary directory. Cold starts or another instance may show fresh sample data. Changes are shared by visitors on the same instance. Do not enter real data or keys. Use PostgreSQL before multi-user review.
- **Local** · Without a database URL, SQLite is stored under `.data/`, configurable through `SUPPORT_DATA_DIR`.
- **Docker Compose** · From `support/`, copy `.env.example` to `.env`, set independent values for `ADMIN_PASSWORD`, `SESSION_SECRET` and `POSTGRES_PASSWORD`, then run `docker compose up -d --build`. The app binds to 127.0.0.1 on port 3000 by default. PostgreSQL 17 uses a named volume on a private network. Run `docker compose down` to stop. Keep the volume and back up the database and session secret securely. Set `APP_ORIGIN` to the exact HTTPS origin behind a reverse proxy. Enable `TRUST_PROXY` only if that proxy rewrites X-Real-IP.

## Read-only team testing

Use a separate, protected preview branch. Scope all four variables to that preview branch only. Set `SUPPORT_MODE=team`, a random `TEAM_PASSWORD` of at least 16 characters, an independent random `SESSION_SECRET` and a restricted `TEAM_DATABASE_URL`. Keep production credentials and admin access out of this environment. Only the password gate, chat, guide viewer and current draft illustrations are available. Sessions expire after eight hours and sign-out revokes the session on the server. Chat uses local matching and on-device screenshot OCR. Test conversations never start model requests or create customer issues.

Prepare the snapshot privately before deploying. The PostgreSQL role needs schema usage on `unitree_team` and only these table privileges.

| Table | Fields | Privileges |
| --- | --- | --- |
| `snapshot` | `id integer primary key, body text` | SELECT |
| `media` | `id text primary key, jpeg text` | SELECT |
| `unitree_rate` | `id text primary key, expires bigint, hits integer` | SELECT, INSERT, UPDATE, DELETE |

Store the sanitized workspace JSON at row 1. Include active products and internal draft projections in `entries`. Remove source fields, review metadata, private links, model settings, customer data and revision history. Use empty arrays for issues, audit and history, and empty objects for live, seen and revoked. Replace instructions awaiting safety approval with a review notice and empty steps. Copy only referenced images, indexed by SHA-256, with base64 JPEG values. Check that the preview role has no access to live tables. A code deployment does not refresh the snapshot. Recreate the sanitized snapshot in a transaction to remove superseded content.

Send the preview link and team password separately. To end a test, revoke the share link and disable the preview database role. Existing deployments retain their environment variables until redeployed or removed.

## Private review and production

1. For this repository layout, select `main` as the production branch. Set the Vercel project's Root Directory to `support` with the Next.js preset and Node 24. Connect the existing GitHub repository using the Vercel Git integration. A push to the selected production branch should trigger a release. Keep GitHub fork protection enabled and give preview deployments separate data and secrets. Do not point a production project at a branch that lacks this directory.
2. Use an empty dedicated database. Set `SUPPORT_MODE=live`, `DATABASE_URL`, `SESSION_SECRET` and `ADMIN_PASSWORD` in the production environment before deployment. A live Vercel app refuses ephemeral storage. Production starts with product metadata only and excludes the bundled demo IDs from customer results. Keep the mode and database consistent for all deployments. Multiple projects must not share the same database.
3. From a trusted private machine with Node 24, run `npm ci` inside this directory. Keep source documents and extracted packages outside the checkout. A package contains a `drafts.json` array matching the Entry schema and optionally a `media/` directory of JPEG files named by SHA-256 digest. A step references `/api/support/media/<digest>`. Only internal drafts with explicit products and source text are accepted. Original Drive links and review notes are administrator-only metadata.
4. Run `npm run import:private -- /absolute/path/to/package --check` to validate before writing. In the shell, supply `SUPPORT_MODE=live` and the target `DATABASE_URL` securely, or an explicit `SUPPORT_DATA_DIR` for local SQLite. Then run `npm run import:private -- /absolute/path/to/package`. The importer skips existing IDs to protect manual edits. It never publishes drafts and does not call external models. This data step is separate from Git builds.
5. Verify counts in **Documents** and **Guides**. In **Test chat**, the signed-in administrator can simulate questions against all current revisions including unverified drafts. The default **Local · drafts** mode runs entirely in your browser. The optional AI modes are described below. Tests never publish content or record a customer issue. Check each source, image, warning, model and sensitive reference. Explicitly set appropriate guides to public, save, review and publish. Check anonymous results in a separate session. Withdraw any guide needing correction.
6. Keep a secure database backup. Before a production cutover, verify a new deployment can still read drafts, images and published revisions. Rotate passwords independently of the stable session secret. Connect real contact channels before inviting customers.

The workspace stores its versioned text snapshot atomically. The admin workspace returns a revision index. Opening a version loads the selected record through a separate authenticated request. An authenticated maintainer may stage up to 100 existing internal drafts with the `stageRevisions` operation. This preserves source attribution, requires the current version, and never reviews or publishes them. Imported illustrations are stored separately in the database and served with access checks against current releases. Admin lists display at most 100 entries per page. Request bodies are capped at 4 MB, and the workspace snapshot sent to the editor is limited to 3.4 MB before audit and issue data. Move to database-backed pagination before scaling beyond this limit.

## Matching and privacy

- The server filters live public revisions by active product and matches explicit codes, titles, synonyms and keywords. Ambiguity triggers a question. Unmatched, risky or unsuccessful cases lead to contact options. Handoffs keep topic labels, model, reason, count and time rather than transcripts or photos. The issue queue is capped at 300 groups and expires after 90 days of inactivity.
- By default, screenshots are read locally with English OCR. Only confirmed text is sent. Chat history is held in tab memory. The admin console requires a signed HttpOnly session. Model credentials are encrypted at rest with a key derived from the server secret.
- Model use is optional and off by default. Allow only approved HTTPS hosts in `MODEL_ALLOWED_HOSTS` and configure each role under **AI models**. The OpenAI preset uses the Responses API and the other chat presets use compatible Chat Completions endpoints. See provider access below. Semantic suggestions require customer confirmation. Instructions always come from a released guide.
- Set `AI_IMPORT=1` only after approving transmission of extracted source text to the chat provider. Optional topic splitting and keyword suggestions still require human review. With no provider, section parsing runs locally.
- The nine initial model entries are examples. Add and enable models under **Products** and assign their guides explicitly. Company sign-in, serial-number lookup, external knowledge sync and automatic ticket creation are future integrations.

## Connect a model provider

1. Set `MODEL_ALLOWED_HOSTS=api.openai.com` on the server and redeploy. The list accepts exact HTTPS hosts separated by commas. Leave `AI_IMPORT` unset or set it to `0` to keep import parsing local. Use a dedicated project key with appropriate limits. Never commit a key.
2. Open `/admin#models`. Under **OpenAI quick setup**, paste the key and select **Apply to 3 roles**. This prepares Chat and Vision with `gpt-6-luna` and Embedding with `text-embedding-3-small`. Reranking remains independent. Select a different available model ID for any role as needed.
3. Click **Test connection** on each role. Each test makes a billable request with synthetic data, without saving changes. A successful test checks the endpoint, model access and expected response shape. It does not measure diagnostic accuracy.
4. Select **Save model settings**. Changes take effect on subsequent requests. Saved keys stay encrypted on the server and cannot be viewed again. Changing the URL or provider requires re-entering that role's key. To stop using a role, disable it and save. Clear the saved key to remove it from the active configuration.
5. Go to `/admin#test` and choose a mode. Use sanitized questions and images only. Check routing with a clear question, a paraphrase, a missing product and an unknown fault code before releasing any guide.

| Test chat mode | Search scope | What leaves this deployment |
| --- | --- | --- |
| Local · drafts | Current revisions, excluding withdrawals | Nothing is sent to a model |
| AI · private search | Current active revisions with local text ranking | Only the administrator's test input, including any image attached for Vision. Chat can rephrase the question. Drafts are never included in model requests |
| AI · published | Current public releases only, using the customer matcher | The question, attached image and relevant public fields as needed. An empty release set skips provider calls |

### Provider access and retrieval

- OpenAI uses `/v1/responses` with strict structured output and `store: false`, plus `/v1/embeddings`. The API project needs permission for both operations. Review the provider's data processing terms before enabling any role.
- Qwen supports Chat, Vision and Embedding. Set the correct regional, workspace-specific compatible base URL if needed. DeepSeek has a Chat preset. Use **Custom** for a company gateway compatible with `chat/completions` (JSON mode), `embeddings` or `rerank` (a results array with index and relevance_score). Approve each exact host in the deployment environment and redeploy before testing. Use the API base URL without an operation suffix. The server rejects redirects.
- For **Custom** Chat Completions gateways such as MiniMax, include the version path required by the gateway (for example `/v1`). The server retries the same address once on a temporary DNS failure or a connection timeout before sending the request. Each attempt has a 14-second limit within the overall search deadline. HTTP errors, interrupted responses and invalid model output never trigger a second inference request.
- Direct matches, safety handoffs and explicit support requests take priority. If a paraphrase needs semantic matching, the platform filters by release and product first, scores the entire eligible set, then passes at most 12 ranked titles and keyword lists to optional topic selection and reranking. The customer confirms a semantic match before viewing instructions. Provider failures, refusals and invalid responses cannot supply repair steps.
- On first use, Embedding receives the question and batches of published titles, keywords, codes and short summaries. Its document vectors are cached separately in SQLite or PostgreSQL. The cache key includes the provider endpoint, model ID, dimensions, guide ID, release version and indexed text. Updated or withdrawn releases cease to be candidates. Cached vectors may remain on disk. Questions are never stored in the vector cache. Without Embedding the server can rank all eligible guides locally using weighted term vectors.
- Private testing uses local term vectors. Enabling models never uploads the private library, publishes guides or grants access to protected images. The independent `AI_IMPORT` opt-in applies to future manual imports only.

## Credits

NextChat code retains its [MIT license](./LICENSE). The [Unitree wordmark](https://www.unitree.com/images/0079f8938336436e955ea3a98c4e1e59.svg) and [Go2 image](https://www.unitree.com/images/b38e5a46270a40b2889b9b60a6388519_214x202.png) are Unitree brand assets from the [official site](https://www.unitree.com/go2). Confirm branding approval before a public launch.
