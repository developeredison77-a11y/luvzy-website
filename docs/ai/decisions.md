# 2026-12-13 — No location at sign-up; the city starts as Kochi (supersedes the 2026-12-07 city suggestion)

- **Decision (owner):** registration never reads the device or browser location. The website and the app show an editable City field that starts as "Kochi"; the member can change it. A blank or missing city is still saved as `UserProfile::DEFAULT_CITY` ("Kochi").
- **Removed:** `POST /api/v1/website/location/city` and `POST /api/mobile/v1/location/city` (`LocationController`, `ResolveCityRequest`, `NearestCityResolver`, `config/location.php`, throttle `location-resolve`), the website `geolocation.ts` and `customerApi.resolveCity`, the app `ApproximateLocationChannel`, `SuggestCity` and its fakes, and Android `ACCESS_COARSE_LOCATION`.
- **Privacy:** the privacy policy now says LUVZY does not access or collect device location. Play Console Data safety: remove "Approximate location".

# 2026-11-20 — Hide Earnings UI from boy accounts

- Omit the Earnings link from desktop navigation, the all-sections menu, and mobile bottom navigation for boy profiles.
- Redirect a boy profile visiting `/earnings` to `/home` before mounting the Earnings page. Keep existing host-only API authorization as the data security boundary and preserve girl access.
- Approved by: user request.

# 2026-11-20 — Home hero skeleton follows request state

- Render the full Home hero skeleton while active profiles, favorites, or chat counts are unresolved. Use the existing request state; add no timer or minimum skeleton duration. On success or handled failure, render the hero immediately.
- Match the hero's responsive layout and content shape, including the greeting and copy, CTA dimensions, portrait cards, and activity panel. Keep a single accessible loading status and honor reduced-motion settings.
- Approved by: user request.

# 2026-11-14 — Low coin balance header alert

## 2026-11-20 — Likes and Matches use search and scroll pagination

- Keep Likes and Matches to one search field and use server pagination in batches of 24, loading subsequent batches through an `IntersectionObserver` near the bottom of the page.
- Reuse the authenticated Explore endpoint with `favorites_only=1`; preserve its existing gender eligibility rules and return each next page on demand.
- In the backend favorites query, use correlated `EXISTS` predicates instead of plucking every favorite ID into PHP. Skip full favorite-profile reads for Explore-only city/interest facets.
- Approved by: user request.

## 2026-11-20 — Explore discovery does not require a city

- Do not require a city for Explore, Favorites, Likes, or opening a counterpart profile. City/Interest facet generation is unused by the website and stays out of this paginated query path.
- Preserve verified opposite-type targeting and known-adult checks. For boy profiles with no stored birth date, follow the existing adult-consent discovery policy; never display a guessed age, and exclude unknown ages from specific age ranges.
- Approved by: user correction to remove city checks from Explore.


## 2026-11-20 — Explore filters and initial result loading

- Remove the City and Interest dropdowns from Explore; retain them on Matches. Keep Explore search, age range, and contact availability filters.
- Fetch all pages for Explore on initial load using batches of at most five concurrent page requests (100 records per page, matching the API maximum). Keep the Matches list’s existing client-side load-more presentation.
- Keep pagination internal for Explore: do not render a separate load-more action after the initial fetch completes.

## 2026-11-20 — Explore scroll loading (supersedes initial-load-all)

- Per user correction, limit initial Explore rendering to 24 profiles and fetch the next 24 when an `IntersectionObserver` sentinel reaches a 350 px prefetch margin near the page bottom. This avoids loading/rendering every profile at once while preserving access to every result.
- Show inline loading and retry feedback for later pages; no Explore load-more button. Matches retains its existing City/Interest and button-based behavior.

## 2026-11-17 — Featured Home profile source

- Add an authenticated `GET /api/v1/home/featured-profile` endpoint selecting the active, verified, adult account with `is_featured=true`; return only fields rendered by the Home card.
- Serve its photo through a separate authenticated endpoint that rechecks eligibility. Never expose the storage path.
- Render the card from the endpoint response; omit the section when no eligible featured account exists.
- Keep existing local preview actions; no live communication or payment is introduced.

## 2026-11-16 — Random Call uses the displayed sample wallet

- Use the persisted demo-store sample balance for profile-rate filtering and simulated call spending; this is the balance shown by the shared header and /wallet.
- Keep target profile eligibility on the authenticated API: active, verified, online, adult girl profiles with photos. Return their rates and the minimum rate; filter affordability in the client because this flow and wallet are explicitly local demo simulations.
- Show a purchase CTA only when eligible profiles exist and the displayed sample balance is below the minimum rate.
- Supersedes the prior Random Call decision to filter against wallet_accounts; the separate backend wallet is not the balance users see or spend in this demo flow.
- Approved by: user correction and request.

## 2026-11-15 — Conditional Random Call coin purchase CTA

- Return the minimum coins-per-minute rate among profiles that pass the Random Call eligibility query, alongside the wallet balance.
- Show a /wallet purchase CTA only when that minimum exists and exceeds the server wallet balance; otherwise present a no-profile message without a purchase CTA.
- Close the Random Call popup when navigating to the wallet.
- Approved by: user request.

## 2026-11-15 — Random Call candidate eligibility

- Query candidates from the authenticated API at each shuffle, instead of using local fixture profiles.
- Include only active, verified, online adult girls with a profile image and a per-minute rate no greater than the viewer's active coin wallet balance.
- Return encrypted profile keys and use a private photo route that rechecks status, verification, online presence, age, and affordability.
- Use the backend wallet balance for the shuffle quote. The call connection and minute charging remain prototype-local.

- **Area:** Signed-in boy header and wallet navigation.
- **Decision:** Show an animated wallet warning only when the demo balance is below 100 coins. Clicking it opens the supplied-style anchored popover; its CTA links to `/wallet`.
- **Rationale:** Use the persisted demo balance and existing wallet destination without changing payment handling.
- **Approved by:** user request.
- **Recorded by:** Codex.

# 2026-11-13 — Terms page belongs to the public website

- **Area:** Public `/terms` route.
- **Decision:** Implement the supplied Terms design as a standalone React website page, render it without authentication, and remove the duplicate Laravel route/view/style. Keep the screenshot’s draft banner and legal placeholders visible.
- **Rationale:** User explicitly assigned the page to `luvzy-website` and requested exact responsive reference matching. A page-local layout preserves the screenshot’s header/footer and keeps it independent of the admin shell.
- **Approved by:** user request.
- **Recorded by:** Codex.

# 2026-11-20 — Reverb page refresh hints

- Use Laravel Echo/Reverb private channels to send resource names only; refresh private REST data after receiving an event.
- Use a credentialed channel authorization fetch after Sanctum CSRF-cookie bootstrap because Pusher's built-in XHR authorization does not send cross-origin session cookies by default.
- Keep the Reverb app secret backend-only. The browser receives only the public key and socket endpoint settings.
- Browser transport works, but current local session auth is unresolved; do not claim live private updates complete until the auth endpoint accepts the browser session.

# Decisions

# 2026-11-20 — Audience role channel naming

- `App.Members.{role}` denotes the member audience role. The browser subscribes using its own authenticated account type; writes by the opposite account type publish invalidations to that audience role.
- Keep channel authorization constrained to users whose persisted profile `account_type` equals the audience role.
- Authenticated browser verification confirmed the per-user and audience subscriptions; the earlier 401 report came from an isolated unauthenticated context.

## Story comment thread refresh

- Story resource invalidation refreshes the Home story feed. If a viewer has comments open, also reload the current comment page and any expanded reply threads; skip these REST reads while the comments panel is closed.

## 2026-11-16 — Active Girls contact options

- **Area:** Home Active Girls API cards.
- **Decision:** Return backend-owned per-profile call/chat enable flags and per-service coin rates; render only enabled actions and display the matching backend rate. Keep controls informational because the app has no backend call/chat endpoint. Require an active authenticated viewer for Active Girls list/photo/like endpoints; do not gate browsing on the viewer having a complete discovery profile, since the Home section is itself a discovery surface.
- **Rationale:** Admin availability settings must control the options shown to members; the current site exposes local demo communication only.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-15 — Active Girls empty state

- **Area:** Website `/home` Active Girls section.
- **Decision:** When the online list is empty, show a compact illustrated empty state with explanatory copy and a refresh action; style a zero active count neutrally.
- **Rationale:** Preserve the section's visual hierarchy and provide a useful next action without displaying fixture profiles.
- **Approved by:** User request and screenshot reference.
- **Recorded by:** Codex.

## 2026-11-15 — Keep adult eligibility for Active Girls discovery

- **Area:** Website `/home` Active Girls API.
- **Decision:** Keep the adult date-of-birth and usable-location filters for profiles shown in discovery, even when admin presence is manually set to online. Explain the eligibility requirement in the empty state.
- **Rationale:** Admin-managed online presence is separate from age eligibility; the local aggregate showed online girl accounts with no date of birth, so their adult status cannot be established.
- **Approved by:** Existing discovery eligibility policy; user request to use admin-managed online presence.
- **Recorded by:** Codex.

## 2026-11-15 — Home Active Girls uses opaque profile keys

- **Area:** Website `/home` Active Girls section.
- **Decision:** Use a dedicated authenticated backend query for active, adult, online girl accounts. Return a Laravel-encrypted URL-safe profile key instead of the database user ID, and resolve that key only on the server for likes and private photo delivery. Replace fixture cards in this section only.
- **Rationale:** Keep the card list backed by current users-table presence while avoiding plaintext database IDs in its frontend payload and URLs.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-15 — Preserve Home section structure during data integration

- **Area:** Website `/home` presentation.
- **Decision:** Keep the established welcome hero, Active Girls, Random Video Calls, and profile/community dashboard sections in their existing order while sourcing profile suggestions and Home values from the protected Home API.
- **Rationale:** The user requested dynamic data and explicitly corrected a redesign that changed the Home sections.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-15 — Home profile detail navigation

- **Area:** Profile cards shown on `/home`.
- **Decision:** Route Home cards to `/home/profile/:id`, load authorized profile details from the backend, and persist interest changes there. API failures show unavailable state with no fixture fallback.
- **Rationale:** Dynamic Home data must remain dynamic after opening a member card.
- **Approved by:** User request; follow-up to independent judge NEEDS-FIX finding.
- **Recorded by:** Codex.

## 2026-11-13 — Local OTP result routing (SUPERSEDED by OTP-first registration handoff)

- **Area:** Website and App OTP login.
- **Decision:** Historical behavior: local/testing requests for unlinked numbers returned `registration_required` before OTP verification. Superseded: all valid numbers now receive OTP; verified unknown numbers receive a one-time registration token. Production request responses remain generic.
- **Rationale:** The fixed demo code was previously advertised for placeholder challenges that could never verify. Returning a registration result only in local/testing fixes the development flow without exposing account existence in production.
- **Approved by:** User request for existing-account home routing and new-number registration routing.
- **Recorded by:** Codex.

## 2026-11-13 — Preserve backend OTP guidance during verification

- **Area:** Website login OTP flow.
- **Decision:** Keep the request notice visible when OTP verification fails. API guidance must clarify demo OTP eligibility and account-linking steps without changing authentication eligibility.
- **Rationale:** Unknown or ineligible numbers receive placeholder challenge IDs to preserve anti-enumeration; those IDs cannot verify. A notice that says only “use 123456” was misleading for this case.
- **Approved by:** User request to fix immediate OTP rejection.
- **Recorded by:** Codex.

## 2026-11-13 — Website phone OTP API boundary

- **Area:** Website `/login` and Laravel customer authentication.
- **Decision:** Use `/api/v1/website/auth/otp/*` and Website-scoped controllers, FormRequests, services and helpers. Preserve the existing `/api/v1/auth/*` contract for the Flutter app until its corresponding API migration.
- **Security:** OTPs are six-digit random values stored only as HMACs, expire after five minutes, allow five attempts, and are one-use. Challenge identifiers are UUIDs; phone fingerprints are keyed; SMS requests and verification have phone/IP throttles. Browser login uses Sanctum's stateful session and rotates the session after verification. SMS uses a fail-closed Twilio adapter.
- **Account linking:** Existing email-only accounts re-authenticate with email/password, then prove control of the new phone by SMS before linking; future sign-ins use phone OTP. New accounts can use the same link flow after registration.
- **Pending:** Twilio credentials must be configured and migrations applied before delivery works. Never use the app's demo `123456` code for authentication.
- **Approved by:** User requested website SMS OTP authentication.
- **Recorded by:** Codex.

## 2026-11-13 — One shared site header and footer

- **Area:** site-wide React routes.
- **Decision:** Render the existing landing page `Header` and `Footer` from one shared app shell on every route. Remove page-local copies from standalone public pages. Keep signed-in controls and mobile app navigation functional within that shared header.
- **Rationale:** User asked for the landing page header and footer to be consistent everywhere. A single source prevents routes from drifting and allows one navigation update to apply across the site.
- **Approved by:** user request.
- **Recorded by:** Codex.

## 2026-11-13 — Public Privacy Policy page

- **Area:** public `/privacy-policy` route and site entry points.
- **Decision:** Integrate the supplied React design, 19-section draft and data tables as a standalone public responsive page. Preserve the draft banner, review notes and operator placeholders; link it from registration consent and Settings. Keep account deletion non-clickable until a real workflow exists.
- **Rationale:** The supplied reference bundle is the visual and draft-content source of truth. The app does not yet provide verified operator details or account-deletion operations, so those must remain explicit launch requirements.
- **Approved by:** user request.
- **Recorded by:** Codex.

## 2026-11-13 — Public Help page route

- Keep the existing React `/help` page as the website Help page and render it outside `<Protected>`. Add a visible FAQ confirming it can be read while signed out.
- Remove the duplicate Laravel Help route, view and stylesheet. Do not make the backend Help links point to a dead route.
- Preserve the website prototype's accurate disclosure that live support is not connected.

## 2026-11-12 — Notifications API integration

- User approved both website and Flutter integration. Use Laravel Sanctum stateful browser sessions with HttpOnly cookies and CSRF; never persist bearer tokens in browser storage. Other demo features remain local.
- Historical decision superseded by phone OTP sign-in and OTP-first registration; email/password remains only for existing-account phone linking and the legacy auth endpoints. By default, the API base follows the browser hostname on port 8002; set `VITE_API_BASE_URL` when hosted elsewhere and configure matching Laravel stateful domains and allowed web origins.

## Approved

### 2026-11-12 — Landing page references
- **Area:** public landing UI
- **Decision:** Treat the 1512px `desktop-preview.png` as the large-screen reference and the 390px `mobile-preview.png` as the small-screen reference; use the supplied static hero poster instead of the animated video on the landing page.
- **Rationale:** Image dimensions and composition identify the intended responsive variants; the poster matches the still image in both references.
- **Approved by:** user request
- **Recorded by:** Codex

### 2026-11-12 — Landing hero video
- **Area:** public landing UI
- **Decision:** Superseded 2026-12-11: the intro video was removed. The hero uses the static `public/images/main-model.webp` image (cover-fit, object-position center 30%); no video playback or reduced-motion video logic remains.
- **Rationale:** The user's screenshot identifies the hero media section; a local public asset keeps playback self-contained and supports browser autoplay rules.
- **Approved by:** user request
- **Recorded by:** Codex

### 2026-11-10 — React application boundaries
- **Area:** architecture
- **Decision:** Use Vite, React, TypeScript, React Router, Zustand, Vitest and Testing Library; keep data access behind local repository contracts. Do not add a server API.
- **Rationale:** Matches the requested stack and supports route-based static UI with a later Laravel repository implementation.
- **Approved by:** user request
- **Recorded by:** Codex

### 2026-11-10 — Prototype visual source
- **Area:** UI
- **Decision:** Reuse the prototype's CSS and available local assets; preserve its branding, route labels, role rules, and demo disclaimers.
- **Rationale:** The prototype is the stated source of truth.
- **Approved by:** user request
- **Recorded by:** Codex

## Awaiting approval

- none

## 2026-11-13 — Help & FAQ design integration

- **Area:** public `/help` page.
- **Decision:** Use the supplied React FAQ structure, content and responsive stylesheet, integrated as a standalone page so its public header/footer and visual system remain intact. Adapt navigation to existing site routes.
- **Rationale:** The supplied folder is the visual and content source of truth; the existing shared app shell has a different header and footer. Keep support submission preview-only until a secure backend endpoint exists.
- **Approved by:** user request.
- **Recorded by:** Codex.

## 2026-11-13 — Community Guidelines page integration

- **Area:** public `/community-guidelines` page and site footer.
- **Decision:** Integrate the supplied design, all 18 policy sections, the publication-draft banner and operator review callouts. Keep draft warnings visible; use the existing public site routes for navigation.
- **Rationale:** Reference README requires operational review before publication. Existing app does not implement every report/moderation flow described in the draft.
- **Approved by:** user request.
- **Recorded by:** Codex.

## 2026-11-13 — Delete Account page integration

- **Area:** public `/delete-account` UI and landing/footer links.
- **Decision:** Preserve the supplied design and explanatory content. Keep preview banner visible and make the public request form a local-only preview that explicitly confirms no request was sent or stored. Do not connect a deletion API or present success.
- **Rationale:** Reference launch checklist says requests require verified identity, backend persistence, anti-enumeration, and data/financial retention handling; those systems are not implemented in this UI task.
- **Approved by:** user request for page implementation.
- **Recorded by:** Codex.

## 2026-11-13 — Phone-only registration and managed cities (luvzy-website)

- Registration requires a backend-issued OTP challenge, then name, active city ID, profile type and adult consent. Email, DOB and password are removed from App/Website signup UI.
- Keep App and Website auth controllers, FormRequests and city endpoints split. Share the challenge, city directory and registration services.
- City options come from active admin-managed rows. Seed important India cities and Kerala district centers; Kochi is the stable default and cannot be deactivated, renamed or moved.
- Preserve legacy `/api/v1/auth/register` compatibility. Phone-only accounts store a random hashed password and nullable email; verified phone values are written internally without broadening User mass assignment.

## 2026-11-13 — OTP-first registration proof (luvzy-website)

- A valid phone enters the same OTP request/verify flow whether it is an existing or new number. Do not reveal account existence until OTP verification succeeds.
- Existing account verification authenticates normally. A verified unlinked number gets a registration-only token made from ten random decimal digits plus sixteen random alphanumeric characters.
- Persist only a keyed HMAC of the registration token; bind it to the phone fingerprint, client-specific login challenge and ten-minute expiry; cap token guesses at five; consume it atomically when creating the account. The registration UI submits that token and shows no OTP entry.

## 2026-11-13 — Website signup location capture

- **Area:** Website OTP registration and Laravel customer profile storage.
- **Decision:** Request browser geolocation when `/register` opens; require a successful fix to submit registration; send latitude, longitude and reported accuracy; store them in encrypted profile columns. Remove only the website city endpoint; retain `/app/cities` for the native app.
- **Rationale:** Website registration should collect device coordinates instead of selecting an admin-managed city. Browser permission remains required, and the browser's accuracy value is shown as an estimate rather than guaranteed GPS precision.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-13 — Boy-profile call spotlight on home

- **Area:** React `/home` experience.
- **Decision:** Give boy profiles a full-width featured sample-call panel and call actions on sample profile cards; preserve the existing girl-profile home flow. Keep profile content, rates and interactions local/static until a future API integration.
- **Rationale:** Make calls immediately discoverable while keeping demo charges and the lack of a live connection clear before starting.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Boy-only active girls and random-call home hub

- **Area:** React `/home` experience.
- **Decision:** For boy profiles, put a horizontally scrollable active girls row with video-call preview buttons before the social feed, followed by a shuffleable random-call suggestion with a direct preview entry point. Hide both call initiation panels for girl profiles.
- **Rationale:** Match the supplied reference and make the shortest call path visible near the top. Keep all profiles and online labels explicitly fictional/static until future API integration.
- **Approved by:** User request and supplied screenshot.
- **Recorded by:** Codex.

## 2026-11-14 — Per-profile contact availability in Active girls

- **Area:** Boy home Active girls cards and static profile fixtures.
- **Decision:** Add optional `availableActions` (`video`, `audio`, `chat`) to `Person`. Render only enabled actions; use a responsive grid based on the number available. Keep sample values static until API integration.
- **Rationale:** Profiles may offer different contact methods without leaving empty buttons or breaking the card layout. Audio uses the local call preview with audio-specific labels and controls; chat links to the existing local thread.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Neon video dashboard reference

- **Area:** Boy-only `/home` visual design.
- **Decision:** Match the supplied reference's hero, call/discovery CTAs, sample activity card, portrait-led Active Girls cards, and vivid random-call banner using existing profile fixture images and app components. Keep girl-profile home separate and preserve all contact availability behavior.
- **Rationale:** Reuse current static profiles and local previews while adopting the reference's layout, contrast, neon accents and content hierarchy.
- **Approved by:** User request and supplied dashboard image.
- **Recorded by:** Codex.

## 2026-11-14 — Video call as primary Active Girls action

- **Area:** Boy home Active Girls profile cards.
- **Decision:** Sort video first and render it as the wide filled primary action. Keep audio and chat as secondary circular icon actions when available; retain full-width labeled action when it is the sole option.
- **Rationale:** Match the supplied action hierarchy while preserving optional contact methods and compact responsive cards.
- **Approved by:** User request and supplied screenshot.
- **Recorded by:** Codex.

## 2026-11-14 — Reference-matched call confirmation

- **Area:** Video/audio pre-call dialog.
- **Decision:** Show the selected sample member, mode-specific heading, live sample balance, per-minute rate, estimated minutes, four-minute cost, balance guidance, and Cancel / Recharge / Start actions in the supplied neon visual style. Retain fictional-profile and local-preview disclosures.
- **Rationale:** Make call cost and available time clear before starting, while matching the requested design and preserving the demo-only behavior.
- **Approved by:** User request and supplied screenshot.
- **Recorded by:** Codex.

## 2026-11-14 — Guided Random Call flow

- **Area:** Boy home Random Call entry points.
- **Decision:** Route both featured Random Call buttons through call-type selection, brief sample matching, match confirmation, coin-balance review, and preview preparation before starting the existing local audio/video preview. Keep profile-specific call buttons on their direct confirmation flow.
- **Rationale:** Follow the supplied demo sequence while explaining sample costs and preserving the local-only behavior.
- **Approved by:** User request and supplied MP4.
- **Recorded by:** Codex.

## 2026-11-14 — Random-call profile shuffle

- **Area:** Boy home Random Call flow.
- **Decision:** Replace the text-first matching indicator with a portrait carousel that cycles fictional profiles, slows down, settles on the chosen match, and hands that same profile to the match details. Respect reduced-motion preference by showing the selected portrait without animated cycling.
- **Rationale:** Make random selection visible and feel deliberate, while preserving continuity between the shuffle and the profile presented as the match.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Random-call selected-profile actions

- **Area:** Boy home Random Call flow.
- **Decision:** Make the selected-profile screen the final call decision point. Show the selected profile’s one-minute rate, provide Shuffle again and Start call actions, and bypass the separate balance review. Shuffle again excludes the current pick when multiple eligible profiles exist.
- **Rationale:** Keep the call price visible beside the profile and reduce the flow to the two requested choices. Preserve the existing first-minute coin check with inline low-balance guidance.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Three-minute random-call balance warning

- **Area:** Selected-profile screen in the Random Call flow.
- **Decision:** When the current balance is below three minutes at the selected profile’s rate, show the exact three-minute cost and coin shortfall with a direct Buy coins link to the wallet. Keep Shuffle again and Start call available.
- **Rationale:** Surface a useful top-up path before a short call runs out while preserving the requested two primary choices.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Floating Random Call dock

- **Area:** Boy home Random Call entry point.
- **Decision:** Add a fixed, circular video-call shortcut at the lower-right. Expand it to show “Random Call” and “Meet someone new now” on hover or focus; reuse the existing Random Call call flow. Provide a dedicated drag handle with pointer and arrow-key repositioning, clamp it to viewport bounds, and keep the handle available on touch devices.
- **Rationale:** Keep random calling visible across the home feed while reducing its footprint until invited. A separate grip avoids triggering the call flow while moving the shortcut.
- **Approved by:** User request and supplied screenshot.
- **Recorded by:** Codex.

## 2026-11-14 — Fixed animated Random Call shortcut

- **Area:** Boy home Random Call entry point.
- **Decision:** Supersede the earlier draggable-dock interaction. Keep the shortcut fixed in the lower-right with no drag grip or repositioning. Add a gentle pulse ring, animated gradient, subtle icon lift, and heart accent; disable animations for reduced-motion preferences.
- **Rationale:** Preserve a stable predictable location while making the primary action more noticeable without a disruptive animation.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Reference match for Random Call shortcut

- **Area:** Boy home floating Random Call shortcut.
- **Decision:** Style the expanded hover/focus state to match the supplied neon pill: layered purple glow, circular video/play medallion, heart accent, floating decorative details, title/subtitle hierarchy, and six-dot ornament. Keep the six dots decorative and the control fixed in place.
- **Rationale:** Match the visual reference while preserving the user’s explicit request to prevent moving the shortcut.
- **Approved by:** User request and screenshot.
- **Recorded by:** Codex.

## 2026-11-14 — Center video mark in Random Call medallion

- **Area:** Floating Random Call icon.
- **Decision:** Center a single video-camera icon inside the circular medallion and remove the overlapping play glyph.
- **Rationale:** Keep the camera mark visually contained and balanced within the round icon.
- **Approved by:** User request and screenshot.
- **Recorded by:** Codex.


## 2026-11-14 — Home skeleton readiness and motion

- **Area:** Signed-in `/home` initial rendering.
- **Decision:** Show a role-specific skeleton while the profile images used by that home layout load; treat image errors as settled so the page cannot remain stuck. Avoid a timer-based delay. Use a subtle stationary shimmer, with animation disabled for reduced-motion users.
- **Rationale:** Home data is synchronous and static today; image readiness is the only real async resource to wait on. The skeleton should preserve the final page’s section order and item counts.
- **Approved by:** User request.
- **Recorded by:** Codex.


## 2026-11-14 — Explore profile discovery reference

- **Area:** Signed-in `/explore` route.
- **Decision:** Use the reference’s full-width neon heading, responsive search/filter toolbar, and image-led profile cards. Preserve opposite-role search and provide eight distinct fictional girl fixtures for the reference grid. Cards use the profile’s available contact actions. The initial skeleton uses the eligible profile count and corresponding action layout, waits for profile photos, and has a short 280 ms minimum visibility to avoid a one-frame flash with the local demo search.
- **Rationale:** Match the visual hierarchy with distinct profiles and keep first-load presentation stable in the static demo while remaining ready for a slower API later.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Explore progressive profile loading

- **Area:** Signed-in `/explore` profile grid.
- **Decision:** Show eight profiles per batch. Add eight distinct fictional girl profiles so the static demo can exercise load-more behavior. Display an accessible shown/total count, progress indicator, and responsive neon CTA; reset the shown count whenever search or filters change. Hide the control after all matching profiles are shown.
- **Rationale:** Match the supplied reference’s progression affordance while keeping the static demo interaction real and avoiding repeated cards.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Shared Explore and Matches directory design

- **Area:** Signed-in `/explore` and `/matches` routes.
- **Decision:** Use one shared profile-directory UI for both routes. Explore searches eligible profiles; Matches searches only profiles in the signed-in member’s existing `likes` state. Keep the same filters, card actions, skeleton, and progressive loading on both pages.
- **Rationale:** Keep the requested page design consistent without treating every profile as a match or duplicating the UI implementation.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-14 — Calls activity dashboard reference

- **Area:** Signed-in `/calls` page and local call-history records.
- **Decision:** Rebuild the page around a dark neon call overview, four activity metrics, filters, and compact history rows. Add optional video/audio mode to `CallRecord` for backward compatibility; records without a mode default to video except the known seeded `sample-call-2`, which is audio. Preserve local detail, chat, delete, and call-again behavior. Keep the average rating as the 4.8 fictional demo metric shown by the reference.
- **Rationale:** Match the supplied dashboard while keeping activity tied to the existing local demo state.
- **Approved by:** User request.
- **Recorded by:** Codex.
# 2026-11-14 — Backend session is the only authentication source

- **Area:** Website login, registration, protected routes and persisted demo state.
- **Decision:** Resolve auth from Laravel `/auth/me` at startup; always rehydrate the frontend with `signedIn: false` and `authStatus: checking`, regardless of stored payload version. Keep auth fields out of persisted demo state. Clear client auth only after the backend confirms logout; on failure, retain signed-in state and ask the user to retry.
- **Rationale:** Local storage is editable and cannot prove a user exists or that a session is valid. A failed logout request cannot prove the backend invalidated its session.
- **Approved by:** User request for dynamic, database-backed authentication and session handling.
- **Recorded by:** Codex.

# 2026-11-15 — Dynamic Website Home API scope

- **Area:** Authenticated Website Home listings and actions.
- **Decision:** Fetch Home profile/listing/story/post/presence/wallet data from the backend and persist user actions there. Keep loading, error, incomplete-profile, and empty states explicit, with no local Home fixture fallback.
- **Rationale:** The browser must not hold static or fabricated member data or authoritative business values.
- **Approved by:** User request to make Home fully dynamic and keep data on backend.
- **Recorded by:** Codex.



## 2026-11-15 — Simplified Home page content

- **Decision:** Keep the welcome/activity hero on `/home`; keep the low-balance wallet alert in the shared header and the shared footer; remove the other Home page sections and align the loading skeleton with the reduced page.
- **Rationale:** Match the two supplied reference screenshots while keeping the global wallet and footer UI available.


## 2026-11-15 — Restore static Neon Home dashboard

- **Area:** `/home` dashboard and random-call entry points.
- **Decision:** Render the reference dashboard using local fixture profiles and demo-store values. Both hero “Start Random Call” and banner “Find Random Call” reuse the existing guided random-call dialog.
- **Rationale:** Match the requested static dashboard and preserve the established call interaction.


## 2026-11-15 — Availability-aware dashboard actions

- **Area:** Home profile card actions.
- **Decision:** Show only each profile’s available video, audio, and chat actions; if the list is empty or missing, show video call as the guaranteed fallback. Adapt action layout to one, two, or three visible options.
- **Rationale:** Match the supplied action row without leaving gaps or collapsing cards when a capability is unavailable.


## 2026-11-15 — Keep Home hero, wallet alert, and footer

- **Area:** Authenticated Website `/home`.
- **Decision:** Render only the welcome/activity hero in the Home route. Preserve the shared-header wallet alert and shared footer; remove all other Home feed sections and their Home-only interaction code. Keep the hero visible while API data loads or is unavailable, using the signed-in profile and zero activity counts as fallbacks.
- **Rationale:** Match the two supplied screenshots and keep the requested page content available without other Home sections.
- **Approved by:** User request.


## 2026-11-15 — Restore static Neon Home dashboard

- **Area:** Authenticated Website `/home`.
- **Decision:** Use local `people` fixtures and the persisted demo store for Home profiles, likes, wallet coins, and call history. Restore the hero, active profile cards, random-call banner, profile summary, and daily streak. Connect both random-call entry buttons to the existing guided random-call dialog.
- **Rationale:** Match the supplied dashboard reference and its local demo interaction behavior.
- **Supersedes:** The latest request to keep only the welcome hero on `/home`.
- **Approved by:** User correction.

## Home Stories viewer (2026-11-15T08:38Z)

- Use the existing local `storyImages`, `storyReactions`, and `storyComments` state for the Home Stories demo viewer; do not add a backend dependency or change the persisted model.
- Each avatar opens one sample story; reaction selection, comments, reply entries, and story navigation remain local. Reply entries keep their marker in persisted strings and render as nested replies.
- Lock ring and image width/height and `box-sizing` so avatar circles remain round at every breakpoint.

## Instagram-style Home story controls (2026-11-15T08:42Z)

- Keep emoji reactions visually unlabeled while retaining `aria-label` text; use the existing full-screen story CSS, floating reaction tray, and message-style comment action.

## Collapsible story reply threads (2026-11-15T08:48Z)

- Keep replies grouped under their parent and collapsed by default. Each parent exposes an accessible View replies / Hide replies toggle; new replies are added to the existing local comment store.
- Use a neutral translucent capsule for emoji reactions, with visible labels removed and screen-reader names retained.

## Featured Home profile section (2026-11-15)

- Place the feature directly after Stories and use the first available active profile, its existing portrait, bio, city, interests, and existing call/chat destinations.
- Use a wide image/details/actions banner on desktop and a single-column, touch-friendly card on phones; preserve the supplied purple/pink neon treatment.
- Use the direct video call confirmation from the featured profile's Video Call button. Keep audio/video selection in the random-call flow only.

## Home interested profiles panel (2026-11-15)

- Reuse saved profile likes as the Home interest list because `/matches` already presents that same list and no separate incoming-interest dataset exists in the frontend. Apply the same blocked-profile exclusion.
- Show up to three profiles on Home, with an overflow tile and header count linked to `/matches`; hide the entire panel when there are no profiles. Layout adapts for one or two profiles rather than reserving empty cards.

## Active Girls city eligibility (2026-11-15T10:28Z)

- Remove city requirements from the Active Girls list, like, and photo endpoints, including the viewer gate. Keep active account, adult DOB, online presence, and boy-viewer requirements.
- Do not query or serialize city for this section; city is optional profile data and must not block display.
- Keep shared discovery eligibility helpers unchanged for other endpoints.

## Active Girls viewer eligibility clarification (2026-11-15T10:37Z)

- Per the user's explicit correction, Active Girls list, like, and photo endpoints require only an authenticated viewer whose account status is `active`; do not gate the viewer by gender, online presence, or DOB.
- Keep target profiles restricted to active, online girl accounts with adult DOB. City remains optional and is not queried or returned.

## 2026-11-16 — Active Girls call actions

- Use the shared `CallButton` dialog for enabled video/audio options so profile, mode, sample balance, and mode-specific coin rate stay consistent with existing call previews.
- Keep chat availability display-only. Retain API-driven capability filtering.
- Save optional name, photo, and profile key snapshots with call records so calls from API profiles remain readable in local call history despite not having static catalog IDs.

## Paid host pricing disclosure — 2026-11-16

- Mark API-designated paid hosts on Active Girls cards and show the host's plan-based chat package, audio and video rates.
- Preserve the legacy `coins_per_minute_chat` field. Paid host package amount and included message count use explicit `chat_coins_per_package` and `chat_message_limit` fields.
- This display does not create chat purchases or call billing; those remain absent from the demo client.

## Active Girls horizontal overflow (2026-11-15T10:50Z)

- Remove the five-profile limit from the authenticated Active Girls list so the API returns all eligible online girls and count remains total eligible online profiles.
- Keep horizontal overflow, scroll snap, touch/keyboard support, and scoped previous/next controls inside Active Girls. Do not alter other Home sections.

## Active Girls verification and ordering (2026-11-15T11:05Z)

- Filter Active Girls targets with `users.is_verified = true` and order by `users.order_number` ascending, then `users.id` for deterministic ties, matching the admin users list.
- Set the response `verified` flag from `users.is_verified`, the same verification property used for inclusion.
## Account switch profile image — 2026-11-17

- Replace persisted profile state on sign-in and clear it on sign-out so account-specific data, including photos, cannot carry across users.
- Include the authenticated user’s own photo URL in auth payloads. Keep image delivery behind the authenticated profile-photo route; permit the active owner to read their own image even when they are not discoverable, while other viewers retain counterpart eligibility checks.
## Viewer-specific active profiles — 2026-11-17

- The authenticated viewer determines the target profile type: girl viewers receive boys; all other supported and legacy viewer states retain girls. The client cannot choose a target type.
- Keep the existing active, verified, online, adult, and paid-host-plan eligibility checks for listings, likes, and photos. Preserve the legacy `/active-girls` routes as aliases while the website uses `/active-profiles`.

## Active Boys actions — 2026-11-17

- For the girl-viewed Active Boys section, offer interest toggle and existing chat icon, and suppress video/audio calls. Persist toggle state through the backend interests API.


## 2026-11-17 — Active Boys Interest uses favorite state

- Keep `user_interactions.type=like` as the canonical favorite for girls viewing boys. Active Boys Interest is the single UI control and calls the existing reversible favorite endpoint; omit the separate heart there.
- Read legacy girl-to-boy rows from `interests` as favorite state for compatibility, and delete the legacy row on the next favorite toggle.
- Serve Home favorites through authenticated `GET /home/favorites`. Return eligible opposite-gender profile display fields and opaque profile keys; keep raw account IDs out of this new feed.
- **Approved by:** User request.
- **Recorded by:** Codex.

## 2026-11-17 — Spotlight member experience

- Use backend settings, date availability, quote, booking, and history as the page source of truth. Keep an idempotency key stable for retries with the same selected dates.
- Hide purchase controls when Spotlight is configured invisible and retain existing booking history.
- Do not route insufficient-balance users into the browser-only demo coin flow; no real top-up endpoint exists.
- **Approved by:** User's Featured Spotlight prompt.
- **Recorded by:** Codex.


## 2026-11-17 — Dynamic Stories frontend

- Keep the existing Stories section, viewer, reaction bar, and comments sheet styling. Wire the existing surfaces to backend API state and add only needed loading, pending, error, upload, and moderation states.
- Treat server responses as source of truth for stories, following, views, reactions, comments, replies, reports, and expiry. Pending stories appear only in the owner’s submission status area.


## 2026-11-17 — Dynamic Chat UI

- Preserve `/chats` layout and use REST polling with incremental message IDs until Reverb exists. The route parameter remains the counterpart's user ID for profile-to-chat links; server authorization and eligibility checks guard every conversation operation.
- Do not present the database `presence_status` as live presence because there is no heartbeat/last-active timestamp. Hide the Online filter and online indicators in chat.
- Reuse the existing call confirmation design but display current server pricing and disable live initiation because only local call previews exist.

## 2026-11-17 — Dynamic Chat frontend

- Use the backend REST APIs as the only source for messages, conversations, allowance and wallet balance. Remove local chat-message storage and fixtures.
- Poll active conversation incrementally every four seconds; refresh list periodically, skip polling while the document is hidden, and reconcile read-through state from API conversation details.
- Preserve the existing Chat two-pane styling. Show compact inline allowance warnings and require confirmation for extension purchases.
- Reuse the current audio/video confirmation popup with Host Plan rates and server balance, but clearly disable start until signaling exists.
- The app's `/wallet` flow is sample/demo coin UI, not a real top-up. Do not navigate there or imply it adds server coins for Chat.
# 2026-11-17 — Dynamic Explore source and eligibility

- Explore reads profiles from authenticated `GET /api/v1/home/explore`; existing page markup and styles remain the presentation contract.
- The API is the enforcement point for active, verified, adult profiles of the opposite profile type. Profile details and photos apply the same verified counterpart rule to prevent stale or forged IDs from bypassing Explore eligibility.
- Search, city, interest, age, contact availability, and pagination are sent to the API. Filter choices come from eligible profiles. `Matches` keeps its existing local behavior.
# 2026-11-17 — Earnings data source and withdrawal flow

- Use the authenticated host earnings API for INR balance, eligibility, period statistics, chart series, payout account, and withdrawal history. Do not use demo reward coins or local withdrawal storage on Earnings.
- Keep the existing layout, card classes, and visual styles. Reuse the existing inline form and apply its current field styling to the payout text inputs.
- Show unavailable statistics/chart values as unavailable because the backend has no finalized commission ledger source yet; never substitute sample values or convert coin activity.
- Submit withdrawal requests with the server payout-account ID and a stable per-attempt idempotency key. Explain reservation and manual review; do not claim bank transfer completion.
- Show payout details masked. Saving/changing account details remains pending manual verification as enforced by the backend.

## 2026-11-17 — Dynamic Likes and Matches

- Keep the authenticated favorites feed's opaque profile-key contract. Add a `favorites_only` filter to the existing Explore endpoint, whose eligible profile payload already supports profile details and chat links.
- Derive favorites from `user_interactions.type=like`; for girl viewers also include legacy `interests`, matching the existing favorites feed semantics. The backend continues to enforce active, verified, adult opposite-role profiles and block exclusions.
- Keep Matches search, filters, card layout, and load-more behavior. Populate Likes' existing grid from all matching API pages and link cards to the dynamic profile-detail route.

## 2026-11-17 — Remove Video Lounge

- Remove `/lounge`, its navigation entry, page component, page-only CSS rule, membership copy, and parity-documentation reference. Keep shared call preview and profile-card components used elsewhere.

## 2026-11-18 — Stories empty/error presentation

- Use the same Stories empty-state composition for an empty feed and a failed feed so load failures do not fall back to the crowded avatar row. Keep failure copy truthful. Make `Create Your Story` the primary action, with retry secondary.
## 2026-11-20 — Directory loading skeletons match page content

- Keep Explore and Favorites/Matches skeletons aligned with their actual headers, search controls, optional Explore filters control, and profile cards. Likes uses its own saved-profile card skeleton matching the existing two-column profile grid and search-only toolbar.
- Use 24 placeholders to match the API batch size. During scroll pagination, retain loaded cards and append same-shape placeholders until the next response arrives. Mark loading regions `aria-busy` and keep the status announcement.
- Approved by: user request.
## 2026-11-20 — Home skeletons follow resolved card geometry

- Render three initial active-profile placeholders and three story slots, matching the Home fixture's initial content (including the viewer's create-story slot).
- Keep each active placeholder to the loaded card's name and verification row. Use the same carousel card dimensions at desktop/mobile breakpoints; avoid an aspect ratio that narrows skeleton cards.
- Approved by: user request for exact content-shape parity.

# 2026-11-20 — Shared realtime unread chat badge

- Use the authenticated `chat/unread-count` endpoint for the global unread total instead of loading conversation page 1. Refresh on `chat` events; poll only while Reverb is disconnected. Reuse the count across Home, desktop navigation and mobile navigation.
- Approved by: user request.

# 2026-11-20 — Home active profiles refresh on realtime presence

- Refresh active cards from `presence`, `profiles`, and `home` invalidation events using a fresh abortable request. Keep the currently loaded list visible during refresh and poll every 15 seconds only while Reverb is disconnected.

# 2026-11-20T11:28:07Z — Coin package storefront

- Reuse `/wallet` as the customer coin package page because it already displays active packages, server balance, purchase history, and Razorpay checkout. Redirect legacy `/premium` and `/coin-packages` URLs there.
- Demo checkout requires an explicit browser confirmation that no charge will occur; the server remains authoritative for package value and balance. Remove local-only membership preview state.
- Approved by: user request for coin purchases instead of monthly plans, with dummy payments until the real integration.
