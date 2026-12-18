# Security Summary

**Reviewed Files**: 22
**Issues Resolved**: 12

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Cross-User PII Leak | `supabase/migrations/20261218_comprehensive_security_hardening.sql` | 21 | A leaderboard select policy allowed any signed-in student to query `full_name` and `avatar_path` from other users' `student_profiles` rows. | High | Fixed | Replaced direct cross-user table read with an own-row policy plus an authenticated `get_leaderboard_standings()` RPC returning only anonymized nickname/metric fields. |
| Rewards & Balance Tampering | `supabase/migrations/20261218_comprehensive_security_hardening.sql` | 72 | Signed-in clients could update or delete `competition_progress`, `subscription_state`, and `reward_claims` directly on `student_rewards_state`. | High | Fixed | Revoked `DELETE`, enforced server-only writes for protected reward/subscription columns via database trigger, and restricted client sync to `reported_post_ids`. |
| Rewards Endpoint Service Guard | `server.ts` | 201 | `/api/rewards/claim` and `/api/rewards/refund` previously fell back to a user-scoped Supabase client when `SUPABASE_SERVICE_ROLE_KEY` was unset. | High | Fixed | Removed user-client fallback; endpoints now require `auth.adminClient` (`service_role`) and return `503` if unconfigured. |
| Wildcard CORS Policy | `supabase/functions/ai-planner/index.ts` | 55 | The Edge Function echoed `Access-Control-Allow-Origin: *`, and Express API routes lacked explicit origin validation. | Medium | Fixed | Added origin allowlist enforcement (`APP_URL`, `ALLOWED_ORIGINS`, same-origin host) returning `403 CORS_FORBIDDEN` for untrusted origins. |
| Missing Rate Limiting & Headers | `server/securityMiddleware.ts` | 75 | Express routes had no per-IP throttling, security headers, CSP, or `no-store` caching directives on `/api/*`. | Medium | Fixed | Added security headers middleware (CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, HSTS, `Cache-Control: no-store`), disabled `x-powered-by`, and added per-route rate limiters. |
| Admin Secret Timing Check | `server.ts` | 363 | `ADMIN_IMPORT_SECRET` comparison used standard string equality instead of constant-time comparison. | Medium | Fixed | Switched secret verification to UTF-8 byte-length check plus `crypto.timingSafeEqual`. |
| Unsanitized User Inputs & Storage JSON | `src/utils/sanitize.ts` | 4 | Form text, community posts/replies, study notes, support messages, and `localStorage` JSON objects lacked centralized sanitization and prototype-key filtering. | Medium | Fixed | Added `sanitizePlainText`, `sanitizeServerText`, `sanitizeContextValue`, and `safeParseStoredObject` (stripping `__proto__`, `constructor`, `prototype`) across client forms and server handlers. |
| Weak Signup Password Policy | `src/utils/sanitize.ts` | 34 | Sign-up forms accepted short 6-character passwords without complexity rules. | Medium | Fixed | Enforced 8–128 characters requiring both letters and numbers on sign-up flows while keeping sign-in compatible for existing users. |
| Unvalidated Signed Attachment URLs | `src/components/PrivateAttachmentPreview.tsx` | 36 | Signed URL strings were passed directly into `<a href>` and `<img src>` without checking protocol safety. | Medium | Fixed | Validated signed URLs with `isSafeHttpUrl()` so only `http:` / `https:` URLs render. |
| Exposed Unreferenced Public Files | `public/assets/aistudio/` | — | Six unreferenced screenshot and CSV files were present in `public/assets/aistudio/` and would be served publicly on deploy. | Low | Fixed | Deleted all six unused public files and configured `express.static(..., { dotfiles: 'ignore' })`. |
| Production Source Maps & Error Leakage | `vite.config.ts` | 41 | Vite build/dev defaults lacked `sourcemap: false` and strict FS confinement, and raw Postgres errors could surface to callers. | Low | Fixed | Disabled production source maps, enabled `server.fs.strict: true`, and masked raw database error details behind safe generic messages. |
| Git History Secret Check | Repository Root | — | Local sandbox has no `.git` history to scan past commits for previously committed secrets. | Medium | Needs Follow-Up | Run `gitleaks detect --source . -v` or `git log -p -S` on your GitHub/local clone and rotate any key ever committed before deployment. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/geminiService.ts`, `.env.example` | `GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, and `ADMIN_IMPORT_SECRET` are read exclusively on the server (`process.env`) and never prefixed with `VITE_`. |
| Admin Question Workflow | `server.ts` | `/api/admin/questions/import` verifies Supabase JWT + admin role/allowlist/timing-safe secret, enforces `160kb` JSON limit, sanitizes question fields, and writes via `service_role`. |
| Database Access & Storage | `supabase/migrations/20261218_comprehensive_security_hardening.sql` | Revokes all `anon` table grants, enforces immutable `search_path = public`, configures private bucket `app-files` (5 MB limit, MIME allowlist) with per-user folder RLS. |
| Password Hashing | `src/components/AuthPages.tsx`, `src/components/SettingsHub.tsx` | Passwords are handled exclusively by Supabase Auth (bcrypt server-side hashing) and cleared from React state after authentication. |
| Dependencies | `package.json`, `bun.lock` | `bun audit` checked 269 packages with 0 known vulnerabilities; `@supabase/supabase-js`, `vite`, `@types/react`, and `typescript` updated to latest compatible patch releases. |

## PoC Verification

### 1. Cross-User Profile PII & Direct Reward Tampering
#### Summary
| Field | Value |
|---|---|
| Issue Type | Broken Object/Column Access Control |
| Impact | High |
| Affected File | `supabase/migrations/20261218_comprehensive_security_hardening.sql:21` |
| Test Scenario | Authenticated student directly runs `supabase.from('student_profiles').select('full_name, avatar_path')` or `supabase.from('student_rewards_state').update({ reward_claims: [...] })` from browser DevTools. |

#### How It Was Fixed
Replaced the broad `student_profiles_select_leaderboard` policy with `student_profiles_select_own` (`auth.uid() = user_id`), added `get_leaderboard_standings()` returning only non-PII nickname/metric fields, revoked `DELETE` on `student_rewards_state`, and added `trg_protect_student_rewards_state` to block non-`service_role` edits to balances/claims.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Signed-in client requests another user's `full_name` from `student_profiles` | Policy at `20261218_comprehensive_security_hardening.sql:23` filters to `auth.uid() = user_id` |
| 2 | Leaderboard UI calls `supabase.rpc('get_leaderboard_standings')` (`realAnalyticsService.ts:676`) | Function selects only `nickname` and aggregated study counts (`20261218_comprehensive_security_hardening.sql:52`) |
| 3 | Signed-in client tries to tamper with `reward_claims` via Supabase client | Trigger `protect_student_rewards_state()` (`20261218_comprehensive_security_hardening.sql:82`) sees role `<> 'service_role'` and raises SQLSTATE `42501` |

#### Conclusion
**Fix Verified** - Neither another student's PII nor reward/subscription balances can be accessed or altered from the browser.

### 2. Stored Script Injection in Forms & Signed URLs
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized User Input & URL Handling |
| Impact | Medium |
| Affected File | `src/utils/sanitize.ts:4`, `src/components/PrivateAttachmentPreview.tsx:36` |
| Test Scenario | Submitting `<img src=x onerror=alert(1)>` in community posts, support tickets, or AI planner `compactContext`, or injecting `javascript:alert(1)` into attachment URLs or `__proto__` into `localStorage`. |

#### How It Was Fixed
Applied `sanitizePlainText` across form submissions, `sanitizeServerText` / `sanitizeContextValue` on Express API payloads, `isSafeHttpUrl` before rendering attachment links/images, and `safeParseStoredObject` for `localStorage` reads.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `<img src=x onerror=alert(1)>` submitted via Community/Support form or `POST /api/planner/ai` | Reaches `sanitizePlainText()` (`src/utils/sanitize.ts:14`) or `sanitizeServerText()` (`server/securityMiddleware.ts:17`) |
| 2 | Tag brackets and `javascript:` / `vbscript:` / `data:text/html:` patterns are stripped; React JSX renders plain strings | Payload neutralized before storage or prompt inclusion |
| 3 | Attachment preview receives non-HTTP signed URL | `isSafeHttpUrl()` (`src/components/PrivateAttachmentPreview.tsx:36`) rejects URL and clears `signedUrl` |

#### Conclusion
**Fix Verified** - Script tags, unsafe URI schemes, and prototype-polluting JSON keys are stripped before storage or rendering.

### 3. Untrusted CORS Origin, Rate Burst & Admin Endpoint Authorization
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Origin Validation, Rate Limiting & Constant-Time Secret Check |
| Impact | Medium |
| Affected File | `server/securityMiddleware.ts:119`, `server.ts:63`, `server.ts:363` |
| Test Scenario | Cross-origin request with `Origin: https://evil.example`, 15 rapid requests to `POST /api/planner/ai`, or unauthenticated/incorrect secret to `POST /api/admin/questions/import`. |

#### How It Was Fixed
Added `createApiCorsMiddleware` enforcing allowlisted origins, `createRateLimiter` with per-route windows (`12/min` AI, `20/min` rewards, `10/min` admin, `60/min` status), and byte-length + `timingSafeEqual` verification on `/api/admin/questions/import`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with `Origin: https://evil.example` hits `/api/*` or Edge Function | `createApiCorsMiddleware` (`server/securityMiddleware.ts:125`) / `resolveCorsHeaders` (`supabase/functions/ai-planner/index.ts:79`) returns `403 CORS_FORBIDDEN` |
| 2 | 13th request within 60 seconds hits `POST /api/planner/ai` | `aiLimiter` (`server/securityMiddleware.ts:196`) returns `429 RATE_LIMITED` with `Retry-After` header |
| 3 | Non-admin or invalid `x-admin-secret` hits `POST /api/admin/questions/import` | `verifySupabaseAuthHeader` / `timingSafeEqual` (`server.ts:344-376`) rejects with `401` or `403` |

#### Conclusion
**Fix Verified** - Untrusted browser origins, request floods, and unauthorized admin import attempts are rejected at the server boundary.
