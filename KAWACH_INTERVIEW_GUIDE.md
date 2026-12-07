# KAWACH — Interview Guide (Easy Hinglish, Code-Verified)

> Ye guide tumhare **actual repo code** padh ke bana hai. Jo cheez code me hai wahi "Hai" likha hai, jo nahi hai wahi "Nahi hai" likha hai.
> Interview me **honesty + clear thinking** hi tumhe select karwayegi. Kawach ek solid **prototype** hai — usko sahi tarike se bechna seekho.

---

## 0. SABSE PEHLE YE PADHO — Current Reality Check

> **Updated: 8 December 2026.** Ye guide current code ke hisaab se reconciled hai. Expiry aur single-use implemented hain; pending items ko neeche explicitly mark kiya hai. Latest verified checks: **19 frontend + 12 backend tests**, production build pass.

| Resume / README Claim | Actual code | Status |
|---|---|---|
| AES-encrypted links | QR mein normal `FRONTEND_URL/print/<fileId>` link hai. AES code nahi; `crypto` random upload names ke liye hai. | ❌ Not implemented |
| 20-second expiry | First owner QR fetch par persistent `expiresAt`; backend deadline check karta hai. Re-fetch validity extend nahi karta. | ✅ Server-enforced |
| Single-use access | Storage bytes fetch hone ke baad unused/unexpired QR par atomic `consumedAt` update; sirf winning request ko bytes, replay ko 410. | ✅ Once-only API retrieval |
| Self-destruct / purge post-access | Owner page access detect ya expiry par delete API call karti hai; cloud delete confirm hone ke baad DB cleanup. | ⚠️ Owner tab/network par dependent cleanup |
| Zero retention | Independent cleanup worker nahi; screenshots, browser/print copies aur cloud-provider retention control nahi hota. | ❌ Guarantee nahi |
| Stateless JWT + secure session | 2h JWT, bcrypt, Bearer header, refresh/new-tab auth restoration. Token localStorage mein hai; HttpOnly cookie/refresh/revocation nahi. | ✅ Basic auth; limitations remain |
| 5+ document formats evaluated | Six extensions configured: jpg/jpeg/png/pdf/doc/docx. JPG/JPEG same format hain; full format/rendering evaluation prove nahi hui. Print popup images ke liye hai. | ⚠️ Configured uploads ≠ all-format printing/testing |
| 99% misuse reduction | Koi measured dataset/calculation nahi. | ❌ Unmeasured |
| End-to-end / military-grade encryption | App-level E2EE nahi. Deployed site HTTPS use karti hai. | ❌ Marketing claim defend mat karo |

### Resume wording jo defend ho sakti hai

1. *“Built and deployed a MERN document-sharing prototype with Cloudinary uploads, QR-linked print pages, and a server-enforced 20-second access window.”*
2. *“Implemented JWT authentication, atomic single-use document retrieval, access-status updates, session restoration, and cleanup retry handling; added 31 automated regression tests.”*

**Precise terms:** QR document ka link hai; authentication JWT se hoti hai. Once-only retrieval physical print count control nahi hai. AES, zero retention aur 99% claim remove/correct karo. Team project mein sirf apna actual contribution bolo.

---

## 1. Project Overview & Pitch

### Problem
Print shop ko document ki reusable copy dene se unwanted storage/sharing ka risk hota hai.

### Kawach ka idea
Owner upload karta hai → QR/clickable link milta hai → logged-in recipient 20s ke andar open karta hai → backend ek baar document bytes deta hai → owner screen “Document accessed” dikhakar cleanup request karti hai. Recipient ko data milta hai, isliye copies/screenshots completely prevent karne ka claim nahi hai.

### 🎤 30-Second Pitch
**Hinglish:** “Kawach ek deployed MERN document-sharing prototype hai. User document upload karke QR share karta hai. Backend 20-second expiry enforce karta hai aur atomic MongoDB update se sirf ek retrieval allow karta hai. Recipient ko reusable cloud URL ke bajaye document bytes milte hain. Owner screen access detect karke QR hide aur cleanup request karti hai. Auth JWT/bcrypt se hai; independent cleanup worker aur encrypted links future improvements hain.”

**English:** “Kawach is a deployed MERN document-sharing prototype with a server-enforced 20-second QR window and atomic single-use retrieval. Authenticated recipients receive document bytes, while the owner page observes access and requests cleanup. It uses JWT, bcrypt, MongoDB and Cloudinary; it does not guarantee zero retention.”

### 🎤 2-Minute Pitch
1. **Problem:** Reusable document copies print shops par reh sakti hain.
2. **Flow:** Login → Cloudinary upload + MongoDB metadata → local QR data URL → first QR fetch starts persistent 20s deadline.
3. **Access:** Recipient browser mein pehle login; backend storage bytes fetch karke unused/unexpired QR atomically consume karta hai.
4. **UI/printing:** Owner ~750ms polling se QR/timer hide karta hai; recipient local blob copy ka image print popup kholta hai.
5. **Cleanup/deployment:** Owner page delete request karti hai; errors par retry. Render ek HTTPS origin par React + Express serve karta hai; database Atlas mein hai.
6. **Limit:** Browser-independent cleanup, AES/signed share capabilities aur reliable PDF/Word printing pending hain.

### 🧠 Analogy
QR ek temporary address card hai; JWT gate par identity check hai. MongoDB `consumedAt` ticket ko used mark karta hai—JWT khud one-time ticket nahi hai.

---

## 2. Architecture & Flows

### 2.1 Architecture
```text
Laptop/phone browser
  └─ Render HTTPS origin: React build + Express /api/v1
       ├─ MongoDB Atlas: users, files metadata, QR data/deadline/consumption
       ├─ Cloudinary: original uploaded document
       └─ qrcode library: PNG data URL, no separate QR cloud upload
```

Local development mein Vite aur Express alag ports par hain. Production Express `client/dist` aur direct `/print/:fileId` routes serve karta hai.

### 2.2 Upload
```text
Owner JWT + multipart file
 → Multer/Cloudinary stream (10MB limit)
 → MongoDB File metadata save
 → qrcode.toDataURL(print-page URL) + QR record save
 → upload success toast → Generate QR page
```
Extra QR Cloudinary upload removed hai. Original file upload ki speed network/cloud par depend karti hai; fixed speedup percentage measured nahi.

### 2.3 QR activate/display
```text
Owner GET /file/qrcode/:fileId
 → ownership check
 → expiresAt absent ho toh atomic initialization: now + 20s
 → used/expired ho toh 410; otherwise QR data URL + printUrl + server times
 → UI countdown + “Open print page”; repeated fetch same deadline
```

### 2.4 Recipient open/print
```text
Phone Chrome mein pehle login → QR scan/link open
 → GET /print/:fileId + JWT
 → check unused/unexpired QR + fetch original bytes (15s storage timeout)
 → atomic findOneAndUpdate: unused + unexpired → consumedAt = now
 → only winner receives bytes; others 410
 → Print.jsx creates local blob URL
 → Print Document click → image popup → window.print()
 → afterprint → close popup + React navigation to dashboard
```
Missing/invalid JWT par sign-in guidance aati hai. Storage fetch fail ho toh QR consume nahi hota; successful claim ke baad network delivery fail ho toh consumed state reset nahi hoti.

### 2.5 Owner status, expiry & cleanup
```text
Active owner page polls GET /file/status/:fileId roughly every 750ms
 ├─ accessed → hide QR/link/timer → “Document accessed” → DELETE request
 └─ deadline ends → hide QR/link immediately → DELETE request

DELETE /file/delete/:fileId
 → JWT + ownership check
 → disable QR before cloud deletion
 → Cloudinary image/raw deletion, invalidation request
 ├─ failure → preserve DB metadata, show retry
 └─ success → delete QR and file metadata
```
Backend expiry/consumption work independently of owner polling. **Physical cleanup is still owner-browser-triggered**; closed/offline owner tab needs a future background worker.

### 2.6 Codebase Mental Map

| File | Kaam |
|---|---|
| `server/server.js` | Env validation, Render frontend origin, await DB, server start/shutdown |
| `server/app.js` | CORS, API routes, /health, production static files + SPA fallback |
| `server/config/db.js` | MongoDB connect; credential-free failure logging |
| `server/routes/authRoutes.js` | register/login/test + safe verified /me response |
| `server/controllers/authController.js` | bcrypt signup/login + 2h JWT |
| `server/routes/fileRoutes.js` | Owner upload, QR fetch, status and deletion |
| `server/routes/printRoutes.js` | Authenticated expiry check, storage fetch, atomic consumption, byte response |
| `server/controllers/qrcodeController.js` | Local PNG data URL + QR record save |
| `server/utils/qrExpiry.js` | First-fetch atomic 20s deadline |
| `server/utils/documentDelivery.js` | Bounded storage download before claim |
| `server/utils/cloudinary.js` | Cloud config/delete; legacy QR upload helper remains unused |
| `client/src/context/AuthContext.jsx` | JWT login state + /auth/me restoration |
| `client/src/components/ProtectedRoute.jsx` | Wait for restore, then guard dashboard/QR |
| `client/src/main.jsx` | Same-origin production API + global toast host |
| `client/src/pages/Dashboard.jsx` | Upload progress, duplicate guard, success/failure toast |
| `client/src/pages/GenerateQR.jsx` | QR/link, timestamp timer, status polling + cleanup/retry |
| `client/src/pages/Print.jsx` | Blob copy, auth/error guidance, image print popup |
| `render.yaml` | Single-origin Render build/start/env configuration |

---

## 3. Database Schema & REST APIs

### 3.1 Three Collections

| Collection | Important fields |
|---|---|
| `users` | name, unique email, bcrypt password hash, phone, timestamps |
| `files` (File) | filename, Cloudinary path, mimetype, size, uploadDate, user, PublicId |
| `qrcodes` (QRCode) | fileId, qrCode PNG data URL, fileUrl print-page URL, createdAt, expiresAt, consumedAt |

- `expiresAt`: first owner QR fetch par now + 20s; later fetch reset nahi karta.
- `consumedAt`: atomic winning retrieval par set; absent means unused.
- `File.content` Buffer declared hai, storage ke liye use nahi hota. Print response bytes temporary backend memory mein fetch hoti hain.
- Schema references: File.user abhi `ref: 'User'`, actual user model `'users'`; populate ref mismatch cleanup pending. Ownership queries direct IDs se chalti hain.
- Default `_id` indexes aur user email uniqueness hain; QR fileId uniqueness/expiry indexes declared nahi. **TTL index/cleanup worker implemented nahi.**
- Code one QR per uploaded file create karta hai; DB-level unique constraint future hardening hai.

### 3.2 REST API Table
Base: `/api/v1`. Auth means valid Bearer JWT.

| Method | Endpoint | Kaam | Auth | Success / main errors |
|---|---|---|---|---|
| POST | /auth/register | Account create | No | 201; missing/duplicate can return 200; 500 |
| POST | /auth/login | JWT + safe login user fields | No | 200; wrong/missing credentials currently 404; 500 |
| GET | /auth/me | Verified user restore, excludes password | Yes | 200; 401; 500 |
| GET | /auth/test | Protected test | Yes | 200; 401 |
| POST | /file/upload | Original upload + QR record | Yes | 200; 400 no file; 413 size; 502 cloud; 504 timeout; 500 |
| GET | /file/qrcode/:fileId | Owner QR/link + deadline | Yes + owner | 200; 404; 410 used/expired; 500 |
| GET | /file/status/:fileId | Owner active/accessed/expired status | Yes + owner | 200; 404; 500 |
| DELETE | /file/delete/:fileId | Disable QR + cloud/DB cleanup | Yes + owner | 200; 404; 502 cloud failure; 500 |
| GET | /print/:fileId | Consume active QR and return document bytes | Yes + active link | 200; 401; 404 missing file; 410; 500 fetch/processing |

`GET /health` API prefix ke bahar hai: DB connected ho toh 200, otherwise 503. Production frontend routes API endpoints nahi hain.

### 3.3 Errors & UI

| Case | Behavior |
|---|---|
| Missing/expired/invalid JWT | Backend 401; print screen sign-in instruction/button. UI legacy 400 auth failures bhi recognizes. |
| Wrong login credentials | Current controller 404; route missing hona zaroori nahi. Response tab ka message dekho. |
| File >10MB | Client check and server 413; upload failure toast |
| Cloud upload reset/timeout | JSON 502/504; readable toast, file selection retry |
| QR expired/used | Backend 410, no document bytes; old QR ko re-fetch se renew nahi kar sakte |
| Storage download fails before claim | No consumption; print returns 500. Remaining validity ho toh a fresh attempt possible. |
| Cloud deletion fails | QR stays disabled/consumed, DB metadata retained, owner can retry |
| Owner closes tab | New expired/consumed API access still rejected; physical cleanup not guaranteed |

Status cleanup pending: login wrong credentials ideally 401; duplicate signup ideally 409. Current behavior ko implemented policy samajhkar defend mat karo.

---

## 4. Har Feature Kaise Kaam Karta Hai

### 4.1 Signup / Login
Signup fields/email check → bcrypt hash (10 rounds) → user save. Login bcrypt compare ke baad 2h JWT deta hai. Signup abhi JWT issue/auto-login nahi karta; signup ke baad login karo. Register response mein full user including hash return hone ka gap abhi hai; /login aur /me safe selected fields dete hain.

### 4.2 Stateless JWT & Session Restoration
JWT payload user `_id` plus library timestamps hai; frontend localStorage se Bearer header bhejta hai. AuthContext startup par `/auth/me` se verified user restore karta hai; ProtectedRoute is check ka wait karta hai. Print ke baad React navigation hai, page reload nahi.

**Limits:** Logout client token remove karta hai; server revocation/HttpOnly cookie/refresh tokens nahi. Phone/browser ka token laptop se transfer nahi hota. JWT login stateless hai, **QR consumption stateful** hai.

### 4.3 Upload, Progress & Formats
Multer multipart request ko Cloudinary stream karta hai; disk storage nahi. Configured extensions jpg/jpeg/png/pdf/doc/docx, 10MB cap, random 12-byte hex + original filename. File input mein `accept` filter hai; ye security validation nahi. Deep content/malware checks aur reliable DOC/PDF handling pending hain.

Axios upload progress, “Saving document…” feedback, in-flight duplicate guard aur 4-second global success/error toasts hain. Cloud upload timeout 30s, client request timeout 45s. Ye timeouts maximum successful upload speed ka promise nahi.

**Formats ko sahi bolo:** Six extensions, JPG/JPEG same format. Current print popup `img` use karta hai—JPG/PNG demo use karo. PDF/DOC/DOCX all-format printing/evaluation claim mat karo.

### 4.4 QR Generation & Link
`qrcode.toDataURL` PNG ko DB mein store karta hai; separate QR cloud upload nahi. QR error correction H hai. QR plain `FRONTEND_URL/print/<fileId>` encodes karta hai, AES/signed share token nahi. UI same URL ka **Open print page** button bhi dikhati hai; consumption/expiry par dono hide hote hain.

### 4.5 Persistent Expiry & Single-use
First QR fetch par conditional atomic update `expiresAt = now + 20s` set karta hai. Backend QR/print routes expiry enforce karte hain; frontend timestamp se remaining time dikhata hai.

Print API original bytes fetch karne ke baad atomic query lagati hai:

```javascript
QRModel.findOneAndUpdate(
  { _id: activeQR._id, expiresAt: { $gt: new Date() },
    consumedAt: { $exists: false } },
  { $set: { consumedAt: new Date() } },
  { new: true }
);
```

Only winner receives bytes; others 410. Owner status polling ~750ms par “Document accessed” dikhakar QR/timer hide karti hai. Network delay UI sync ko delay kar sakta hai, backend enforcement ko nahi.

### 4.6 Cleanup / Self-destruct Scope
Owner page access detection **ya** expiry par deletion request karti hai. Backend ownership verify → QR disable → image/raw cloud deletion → success par QR + File records remove. Failure par metadata retained + retry. Already absent cloud asset idempotently handled hai.

Original file Cloudinary mein hai; new QR image DB mein hai, cloud QR orphan create nahi hota. Legacy QR cloud images ka migration/cleanup automatic nahi. Owner tab closed/offline ho toh independent cloud purge worker abhi nahi.

### 4.7 Print Page Protection
Print endpoint bytes return karta hai; recipient `Blob` URL se loaded copy print karta hai. New/replayed retrieval blocked; loaded data ko once-only physical print tak restrict nahi kar sakte. Blob URL page unmount par revoke hota hai. Popup blocked ho toh copy retained, allow popups karke retry possible. `afterprint` dialog close event hai, physical printing ka proof nahi.

Right-click/select/shortcut blocking sirf deterrent hai; screenshot/save prevention guarantee nahi. Cloud origin asset abhi private/authenticated storage mein migrate nahi hua; owner upload response mein original URL milta hai.

### 4.8 Frontend/Backend Access
Home page par account navigation always present hai: signed out ho toh Login/Sign up, signed in ho toh Dashboard/Logout; restore ke waqt loading status. Signed-in hero mein Go to dashboard bhi hai. Dashboard/QR owner pages ProtectedRoute se guarded hain. Print screen backend JWT failure ko clear sign-in message deti hai. QR fetch/status/delete ownership check karte hain. Recipient print ke liye **valid JWT + active fileId link** chahiye; dedicated recipient-bound signed capability nahi. Stronger link authorization future hardening hai.

---

## 5. Tech Stack — "Why This Over That?"

### 5.1 Stack Summary

| Layer | Kya use hua |
|---|---|
| Frontend | React 18, Vite, Tailwind CSS, React Router, Axios, GSAP (animations), react-hot-toast, react-icons |
| Backend | Node.js, Express 4, Mongoose |
| DB | MongoDB |
| Storage | Cloudinary |
| Upload | Multer + multer-storage-cloudinary |
| Auth | jsonwebtoken, bcrypt |
| QR | `qrcode` (generate). `jsqr` aur `qrcode.react` frontend me installed hain par abhi use nahi ho rahe |
| Misc | cors, morgan (logs), dotenv |

### 5.2 Comparison Tables

**MERN vs alternatives**

| Option | Kyu nahi / kyu haan |
|---|---|
| **MERN (chosen)** | Poora stack JavaScript me. Ek language, fast prototyping, JSON end-to-end, bada community. |
| SQL (MySQL/Postgres) | Humare data simple hai (3 collections, kam relations). Schema flexible chahiye tha. SQL bhi chal jata — bas MERN me Mongo natural fit hai. |
| Django | Python seekhna padta, frontend alag hoga. Hum JS me comfortable the. |
| Spring Boot | Heavy setup, chhote prototype ke liye overkill. |
| Next.js | SSR/SEO ki zarurat nahi (login ke peeche ka app hai). React + Vite lighter hai. |

🎤 **1-line answer:** *"Poora stack JavaScript me tha, aur app simple CRUD + file flow hai, to MERN fastest aur sabse comfortable choice thi."*

**Cloudinary vs alternatives**

| Option | Comparison |
|---|---|
| **Cloudinary (chosen)** | Setup easy, free tier, upload + delete API simple, URL milta hai |
| Server ki local disk | Server restart / deploy pe file kho sakti hai; scale nahi hota |
| MongoDB Buffer / GridFS | GridFS valid file-storage option hai; managed Cloudinary upload/delete integration prototype mein convenient thi |
| AWS S3 | Production me best (private bucket + presigned URL + lifecycle rules), par setup complex. **Hum future me S3 pe jaa sakte hain.** |

🎤 *"Prototype ke liye Cloudinary quick tha. Production me S3 + presigned URLs better rahenge."*

**JWT vs server-side session (cookie transport alag concept hai)**

| | JWT (chosen) | Session |
|---|---|---|
| Server state | Nahi (stateless) | Haan (store chahiye) |
| Scale | Easy (kisi bhi server pe verify) | Shared store (Redis) chahiye |
| Revoke karna | Mushkil (expire hone tak valid) | Easy (session delete) |
| Hamara case | Chhota app, simple | Zyada secure revoke ke liye |

🎤 *"Stateless hai to scale easy, par instant revoke nahi hota — iske liye short expiry + blacklist/Redis add karenge."*

**QR vs OTP vs Email link**

| | QR (chosen) | OTP | Email link |
|---|---|---|---|
| Physical shop pe | Bahut aasaan (scan) | Type karna padta hai | Shopkeeper ko email access nahi |
| Speed | Fast | Medium | Slow |
| Risk | Photo kheench ke share ho sakta hai | SIM/SMS risk | Email forward risk |

🎤 *"Shop pe scan se fast aur frictionless experience milta hai — isliye QR."*

**AES vs RSA (agar poochha jaye)**

| | AES (symmetric) | RSA (asymmetric) |
|---|---|---|
| Key | Ek hi key | Public + private pair |
| Speed | Bahut fast | Slow |
| Use | Data/file encrypt | Key exchange / signatures |
| Note | **Kawach me abhi implement nahi hai** | Bhi nahi |

🎤 *"Agar encryption add karta, to link/data ke liye AES-256-GCM (authenticated encryption) use karta, kyunki fast hai aur tamper bhi detect karta hai."*

---

## 6. Deployment, Config, Testing

### 6.1 Current Deployment
Demo URL: **https://kawach-bnpf.onrender.com**. User ne deployed phone scan/open flow working confirm kiya hai; physical printer/load-test result claim nahi.

Render par frontend + Express **same HTTPS origin**; Atlas DB aur Cloudinary original storage. `render.yaml` build/start settings aur `.node-version` Node 22 configure karte hain. Express `client/dist` + direct QR routes serve karta hai; unknown API URLs JSON 404 return karte hain.

| Variable/config | Meaning |
|---|---|
| PORT | Host-provided HTTP port; app binds 0.0.0.0 |
| NODE_ENV=production | Express built frontend serve kare |
| MONGO_URL | Atlas Drivers URI; credentials and network access correct hon |
| JWT_SECRET | Sign/verify; Blueprint generates random value |
| CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET | Backend-only upload/delete credentials |
| FRONTEND_URL | Local QR/frontend origin; Render production RENDER_EXTERNAL_URL se auto set |
| VITE_BACKEND_API | Local API URL; production blank means same origin |

Local `.env` ignored hain; tracked `client/.env.production` contains only blank API base. Atlas URI field mein **sirf URI**, repeated `MONGO_URL=` assignment/quotes mat paste karo. DB connection failure par app start nahi hoti; URI credentials log nahi hote. CORS configured frontend origin use karta hai; HTTPS Render terminate karta hai.

Render free service inactivity ke baad sleep kar sakti hai—demo se pehle site open karke ready rakho. Setup/troubleshooting Section 17 mein hai.

### 6.2 Actual Verification
Latest run: **19 frontend + 12 backend tests pass (31 total)**; production build pass.

| Suite | Covered examples |
|---|---|
| Frontend: Vitest + Testing Library + jsdom | Home login/logout/dashboard navigation + restoration transition, QR deadline/background tab, access detection/hide, failed cleanup retry, duplicate upload guard, session restore, print popup/navigation, replay + phone-login messages |
| Backend: node:test + HTTP fetch | Local QR generation, deadline preservation, API expiry/replay, 8 concurrent requests/one byte response, failed storage fetch without consumption, owner status, /me, production deep routes |

Backend DB/cloud operations mocked hain; live multi-instance race/load test nahi hua. Live tiny diagnostic PNG upload ~3.3s thi aur delete confirm hua—full-app performance benchmark nahi. Postman/all-format tests run hone ka unsupported claim mat karo.

```powershell
# client folder
npm test
npm run build
# server folder
npm test
```

### 6.3 Interview Demo Checklist
1. Phone Chrome mein deployed HTTPS origin par **pehle login**; login token laptop se transfer nahi hota.
2. Laptop par small JPG/PNG upload; success toast/progress dekho.
3. Generate QR; 20s ke andar scan ya Open print page click.
4. Owner screen “Document accessed” + QR/timer disappearance dekho.
5. Recipient Print Document; popups allow; dialog scanned device par khulega.
6. Link dobara open karke 410/unavailable behavior dekho; loaded page refresh mat karo before printing.
7. Separate fresh upload par unopened QR expire hone do; cleanup success DB/cloud se verify karo.
8. Failure cases (wrong-owner/oversize/cloud/network) ko manual-check checklist samjho, all completed tests mat bolo.

---

## 7. Resume Points — Defense Guide

### Bullet 1
Original claim: *“Built a secure full-stack MERN web application featuring QR-based authentication and AES-encrypted links with a 20-second expiry, and implemented an automated self-destruct mechanism via RESTful APIs to purge files post-access, achieving zero data retention.”*

| Keyword | Actual implementation / safe answer |
|---|---|
| MERN | React, Express, MongoDB, Node; Render + Atlas deployment |
| QR authentication | QR link deta hai; JWT identity verify karta hai |
| AES links | Not implemented; QR plain fileId-based URL hai |
| 20s expiry | Implemented in DB + backend checks, starts on first QR retrieval; older 60s wording correct karo |
| Post-access self-destruct | Owner observes access and requests cloud/DB deletion; independent worker missing |
| Zero retention | Cannot guarantee browser/cloud/provider deletion; remove absolute claim |

### Bullet 2
Original claim: *“Hardened single-use access with stateless JWT authentication and secure session management, evaluating 5+ document formats and mitigating data misuse risks by 99%.”*

| Keyword | Actual implementation / safe answer |
|---|---|
| Stateless JWT | 2h login token, bcrypt, Bearer verification |
| Single-use | MongoDB atomic consumedAt update; JWT alone does not implement it |
| Secure session | Verified startup restoration; localStorage XSS + no-revocation limitations remain |
| Formats evaluated | Six allowed extensions; JPG/JPEG aliases, image print popup only. Full format test evidence absent |
| 99% risk reduction | No measured data; remove percentage |

**“Stateless JWT mein single-use kaise?”**
> “Authentication stateless hai. Per-document single-use state MongoDB mein expiresAt aur consumedAt se rakhi hai. Storage fetch ke baad atomic unused/unexpired check-update sirf ek response ko bytes dene deta hai.”

**“Zero retention / 99%?”**
> “Neither is a verified guarantee. We restrict new retrieval and request cleanup; once the browser has content, copies/screenshots/print spoolers remain outside server control. I use ‘reduced repeated-access risk’ without a percentage.”

Use Section 0 ke corrected resume bullets. Apni actual contribution aur jo tests run hue hain wahi bolo; unimplemented AES ko past work mat bolo.

---

## 8. Technical Challenges — Code-Based Examples

> Sirf woh challenge apna experience bolo jo tumne actually work kiya. Neeche current design ke explainable tradeoffs hain, invented project history nahi.

### Challenge 1 — Upload delay
Original plus QR image ke two cloud uploads sequential the. QR ko local data URL + DB record banakar second remote operation remove ki. In-flight upload guard, progress aur JSON network errors added. Fixed upload latency guarantee nahi.

### Challenge 2 — Cloud cleanup
Image/raw deletion fallback aur invalidation request use ki. Failure ko success bolne ke bajaye retry metadata preserve hoti hai. Access disable karna aur physical cloud deletion alag operations hain.

### Challenge 3 — Concurrent/repeated document opens
Read-then-mark unsafe hota. Backend storage bytes fetch karke atomic unused/unexpired QR claim karta hai. Tests mein 8 simultaneous HTTP requests mein 1 byte response, others 410. DB/cloud mocked; cross-instance live test pending.

### Challenge 4 — QR visible after expiry
UI cloud deletion ka wait karti thi. Ab timestamp deadline par QR hide first, cleanup async; backend expiry persistent hai. Background-tab recheck + cleanup failure UI/retry added.

### Challenge 5 — Apparent logout after print
Popup full reload se React user state lost thi. React navigate + /auth/me restoration + ProtectedRoute loading gate add kiya. Phone ka separate login necessary; JWT has 2h expiry.

### Challenge 6 — Loaded content vs consumed link
Recipient temporary blob copy retain karta hai, isliye QR consume aur cloud cleanup ke baad image print possible hai. Popup blocked ho toh page retained. New retrieval single-use hai; physical printing/screenshots restrict karna guaranteed nahi.

---

## 9. Edge Cases & Grill Scenarios

### 9.1 Two requests at once
Dono storage fetch kar sakte hain; MongoDB atomic claim sirf ek ko bytes return karne deta hai. Loser 410. Code normally one QR per upload create karta hai; DB-level QR fileId unique constraint hardening pending.

### 9.2 Replay: JWT vs document link
Login JWT 2h tak reusable hai. Consumed/expired document link se fresh API retrieval reject hoti hai. Existing loaded blob/previously obtained original cloud URL JWT consumption se erase nahi hote.

### 9.3 Storage failure / crash / dropped connection
- Storage read claim se pehle fail: no consumption; remaining validity mein a new attempt possible.
- Claim ho gaya, recipient response lost: consumed state retained; new upload needed.
- Server restart: MongoDB deadline/consumed state survive; exact cloud cleanup needs worker.
- Owner tab closed/offline: cleanup request may never run; API expiry still applies.

### 9.4 Client-side risks
Screenshot, browser save/cache, printing/spooler copies possible. no-store headers aur blob URL revocation data already received ko securely erase nahi karte. Right-click/shortcut blocking security boundary nahi hai.

### 9.5 Scalability
10,000-user bottleneck measured nahi. Measure first: cloud API latency/rate limits, backend memory (up to10MB storage buffer/request), Mongo indexes, active-owner status polling (~750ms), single Node instance. Future: streaming/private storage, cleanup queue, useful indexes, rate limiting, horizontal scaling. JWT verification can be distributed; cleanup reliability remains separate.

---

## 10. Future Improvements — Remaining Work Only

### 10.1 Roadmap
| Area | Current implementation | Remaining improvement |
|---|---|---|
| Expiry | DB expiresAt + API checks implemented | Cleanup worker with restart recovery/retries |
| Single-use | Atomic consumedAt claim implemented | DB-level unique QR/file constraint, real Mongo/multi-instance tests |
| Share authorization | JWT + active fileId link | Signed/random recipient-scoped capability; AES if justified |
| Orphan cleanup | Owner-triggered delete/retry | Independent worker; upload failure compensation; legacy cloud QR cleanup |
| Storage | Original cloud asset, bytes proxied to recipient | Private/authenticated delivery, lifecycle policy, streaming |
| Session | LocalStorage JWT + /me restore | HttpOnly cookie design, CSRF defense, refresh/revocation, rate limiting |
| Formats | Six extensions configured, image print popup | Content/malware validation, PDF/Word viewer/conversion, format fixtures |
| Testing | 31 automated regression tests | CI, real DB/cloud integration, mobile browser and load tests |
| Headers/errors | Frontend-origin CORS, JSON upload errors | Security headers; consistent login/signup errors; registration hash exclusion |

### 10.2 Interview se pehle kya practice karo
Fresh JPG/PNG upload, visible toast, pre-logged-in phone scan, QR consumed message, print dialog, replay rejection, unopened 20s expiry. Server expiry/single-use ko “future plan” mat bolo—they are implemented. AES, zero retention aur measured percentage ko implemented mat bolo. Sirf resume match karne ke liye timer 60s mat badlo; actual window 20s hai.

### 10.3 Small gaps still in code
- Register response full user/hash return karti hai; login/me safe fields use karte hain.
- Signup JWT/auto-login nahi; login after signup. Signup toast library react-toastify hai, global host react-hot-toast ka; signup notification wiring cleanup pending.
- File.user model ref mismatch; File.content unused; QR fileId unique constraint absent.
- jsqr/qrcode.react and npm crypto/path packages unused/unnecessary cleanup.
- Home page E2EE/military-grade text and unmeasured stats actual guarantees nahi.
- Main DB URI secret log removed; all log paths ka complete security audit claim nahi.
- Login wrong credentials 404 and generic frontend toast remain; user ko Response tab check karna pad sakta hai.

---

## 11. Top 30 Interview Questions + Easy Answers

### Category A — Architecture, DB, API
**Q1. Kawach kya hai?**

Print-shop document-sharing prototype with 20s QR window, JWT login and atomic once-only retrieval.

**Q2. Problem kyu choose ki?**

Reusable document copies ki unwanted retention reduce karne ka use case; exact personal motivation apna actual bolo.

**Q3. Architecture?**

React + Express same Render HTTPS origin → MongoDB Atlas metadata/QR state + Cloudinary original file. Backend recipient ko bytes deta hai.

**Q4. MongoDB kyu?**

Simple metadata/JSON model aur single-document atomic updates convenient; SQL bhi suitable alternative ho sakta hai.

**Q5. Collections?**

users, files, qrcodes. QR contains expiresAt/consumedAt; PNG data URL bhi DB mein hai.

**Q6. Main APIs?**

auth/register, auth/login, auth/me, file/upload, file/qrcode/:id, file/status/:id, file/delete/:id, print/:id.

**Q7. File disk par store hoti hai?**

Upload Cloudinary stream hota hai, DB metadata. Print retrieval backend memory mein original bytes buffer karta hai; local disk copy nahi.

**Q8. Protected routes?**

React restore/loading guard UX deta hai. Backend JWT, owner management checks, active QR deadline and atomic consumption enforce karta hai.

### Category B — Security & Auth
**Q9. Password protection?**

bcrypt, 10 rounds, stored hash. Registration response hash exclusion is a remaining bug.

**Q10. JWT kaise?**

User _id, signed with JWT_SECRET, 2h expiry; localStorage → Bearer header.

**Q11. Stateless matlab?**

Login session table ke bina token verify. QR consumption state MongoDB mein alag hai.

**Q12. JWT limitations?**

LocalStorage XSS risk, no instant revocation/refresh flow. Restoring UI state secure-cookie redesign nahi hai.

**Q13. AES use kiya?**

Nahi. Plain print-page URL hai. HTTPS transport encryption ko AES link encryption/E2EE mat bolo.

**Q14. QR ke andar?**

FRONTEND_URL/print/<fileId>, same target clickable link par bhi. Render URL production mein automatically set hota hai.

**Q15. Authorization kaise?**

QR fetch/status/delete owner-only. Print: valid JWT + known unused/unexpired link. Dedicated signed recipient-scoped grant future hardening hai.

**Q16. Right-click block security hai?**

Deterrent only. Real implemented controls backend deadline + once-only API retrieval hain; screenshot prevention guarantee nahi.

### Category C — Expiry, Races & Resume
**Q17. Main challenge?**

Async cloud cleanup ko access/UI expiry se separate karna, aur simultaneous requests ko one winner tak restrict karna.

**Q18. 20s expiry kaise?**

First QR fetch sets persistent expiresAt; backend verifies; client timestamp display. Older 60s wording inaccurate thi.

**Q19. Owner tab close kare?**

Expiry/used-state API access block karte hain. Browser-triggered cloud cleanup may not run; worker pending hai.

**Q20. Stateless JWT se single-use?**

JWT identity check karta hai; MongoDB atomic consumedAt update document ko one-time banata hai.

**Q21. Zero retention?**

Guarantee nahi. New retrieval restrict aur cleanup request karte hain; recipient copies/provider storage beyond this guarantee hain.

**Q22. 99% number?**

No measured evidence. Percentage remove karo; qualitative risk reduction bolo.

**Q23. Two people open together?**

Atomic unused/unexpired claim: one byte response, others 410. Parallel-request regression test hai, real distributed-load validation pending.

**Q24. Read/response failure?**

Storage read failure before claim QR retain karta hai; after claim response loss consumed rehta hai. New upload needed ho sakta hai.

### Category D — Deployment, Tests, Ownership
**Q25. Secrets/deploy?**

Ignored local .env; Render environment values, generated JWT secret; Atlas DB; no Mongo URI logging. Frontend has no secret credentials.

**Q26. Tests?**

19 frontend Vitest + Testing Library, 12 backend node:test cases. Build passes. Backend DB/cloud mocked; full-format/live load tests not claimed.

**Q27. Scale?**

Measure cloud latency, buffer memory, polling traffic, DB indexes and instance limits; then streaming/queue/indexing/scaling.

**Q28. Personal contribution?**

README team credits preserve karo; sirf actual files/changes you worked on explain karo.

**Q29. Next improvement?**

Independent cleanup worker, private/signed share delivery, cookie/session hardening, reliable PDF/Word support and integration tests.

**Q30. Key learning?**

Authentication, once-only authorization, expiry, UI state and physical deletion separate concerns hain. Browser countdown security boundary nahi.

---

## 12. 5-Minute Pre-Interview Cheat Sheet

| Cheez | Current value |
|---|---|
| Login JWT | 2h, localStorage/Bearer, /auth/me restore |
| Password hashing | bcrypt 10 rounds |
| Upload limit | 10MB |
| Configured extensions | jpg/jpeg/png/pdf/doc/docx; JPEG aliases count once |
| QR window | 20s from first owner QR fetch |
| Single-use marker | consumedAt, atomic unused/unexpired update |
| Owner status check | Roughly every 750ms |
| QR PNG / correction | Data URL in DB / H |
| Automated checks | 19 frontend + 12 backend; production build pass |
| Public demo | https://kawach-bnpf.onrender.com |

### Flow
1. Phone Chrome aur laptop par same deployed origin mein pehle login.
2. Laptop small PNG/JPG upload → progress + success toast.
3. Generate QR/link → backend 20s window start.
4. Recipient opens → backend fetch bytes + atomic consume → owner QR/timer hide.
5. Loaded copy Print Document → dialog; owner page cleanup request. Reopen rejected.

### Five Golden Lines
1. “JWT authentication stateless hai; single-use document state MongoDB mein hai.”
2. “Server expiry enforce karta hai, browser remaining time dikhata hai.”
3. “We provide once-only retrieval, not control over physical print count.”
4. “Owner page cleanup request karti hai; browser-independent cleanup worker is pending.”
5. “AES, zero-retention guarantee aur 99% number ka unsupported claim nahi karta.”

**Demo fallback:** Camera/Lens slow ho toh same QR target ka Open print page button use karo. Laptop camera scanner app mein built-in nahi. Phone par login first; expired QR ke liye fresh upload. Real paper print/spooler cleanup ka proof claim mat karo.

---

## 13. Short Interview Revision — Easy Hinglish

> Current code ke quick answers. **Implemented feature, measured result aur future plan alag bolo.**

### 13.1 Ready line
> “Kawach ek deployed MERN prototype hai. QR ki validity first retrieval se 20s hai aur backend unused/unexpired QR atomically consume karke ek hi request ko document bytes deta hai. Owner page access detect karke QR/timer hide aur cleanup request karti hai. Auth JWT/bcrypt se hai; cleanup worker, AES aur all-format printing pending hain.”

**Flow:** Login → upload/toast → QR/link → recipient authenticated fetch → atomic consumedAt → owner accessed state + cleanup request → loaded image prints.

### 13.2 Start commands — Bas do terminals

**Pehli baar:** Node.js, MongoDB connection aur Cloudinary account ready rakho. README ka Node 14 instruction outdated hai; repo ke Vite 6 ke liye Node 22.x use kar sakte ho. Existing `.env` ho to overwrite mat karo.

`server/.env`:

```env
PORT=8080
MONGO_URL=mongodb://127.0.0.1:27017/kawach
JWT_SECRET=replace_with_a_long_random_secret
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
FRONTEND_URL=http://localhost:5173
```

Local `MONGO_URL` ke liye MongoDB running chahiye; Atlas ho to apna connection string lagao. `client/.env`:

```env
VITE_BACKEND_API=http://localhost:8080
```

**Terminal 1:**

```powershell
cd "C:\Users\Prince\OneDrive\Desktop\kawach\server"
npm install --legacy-peer-deps
npm start
```

**Terminal 2:**

```powershell
cd "C:\Users\Prince\OneDrive\Desktop\kawach\client"
npm install
npm run dev
```

Website: `http://localhost:5173`. API check: `http://localhost:8080/`; terminal me DB connected bhi check karo. **Agli baar install commands skip karo.** Band karne ke liye `Ctrl+C`.

- Server install flag Cloudinary packages ka declared version conflict bypass karta hai; compatibility fix nahi karta.
- Root me `package.json` nahi; backend combined `dev` script me package/path issues hain. Upar ke do terminals use karo.
- Client API URL me `/api/v1` extra mat jodo. Env badlo to restart; secrets client env me mat rakho.
- PowerShell npm block kare to `npm.cmd` use karo. Client me `npm run build` build banata hai; backend alag chalta rahega.

### 13.3 Resume defend karne ki lines

| Interviewer pooche | Current answer |
|---|---|
| QR authentication? | QR link hai; login JWT se. |
| AES links? | Not implemented; HTTPS ko app-level AES/E2EE nahi bolunga. |
| 20s/60s expiry? | Actual persistent window 20s from first QR fetch; backend enforces, not just UI. 60s wording incorrect. |
| Post-access cleanup? | Owner status polling detects access and triggers delete; no independent worker yet. |
| Stateless + single-use? | JWT identity stateless; QR consumedAt is DB state, updated atomically. |
| Zero retention / 99%? | Neither guaranteed/measured; repeated retrieval restrict hoti hai. |
| Formats? | Six extensions configured, JPG/JPEG aliases. Image print works; complete PDF/Word evaluation not claimed. |
| Session? | 2h JWT/localStorage + verified restore; no HttpOnly/refresh/revocation. |
| Deployed? | Render single HTTPS origin, Atlas DB, Cloudinary original files; phone flow user-confirmed. |

**Safe wording:** “Deployed a MERN prototype with server-enforced 20-second QR expiry, atomic single-use retrieval, access-state updates and cleanup retry handling.”

**Personal contribution:** Actual files/change aur team scope bolo. Claim correct karna ho toh “Intended aur implemented scope wording mein mix hua tha; current behavior code se explain karta hoon.”

### 13.4 Why this stack over another?

**Formula:** Need → chosen tool ka benefit → alternative kab useful. Kisi tool ko universally best mat bolo.

| Choice | Bolne layak reason + alternative |
|---|---|
| React over plain JS | “Changing screens ko components/state se organize kiya; static page hota to plain JS enough.” |
| Vite over Next.js | “Browser UI + separate API ke liye simple setup; server rendering/SEO important hota to Next.js evaluate karta.” |
| Tailwind over Bootstrap/CSS | “Custom responsive UI quickly bani; ready-made components ke liye Bootstrap bhi valid.” |
| Node/Express over Django/Spring | “Frontend/backend dono JavaScript aur team familiarity; Python/Java team hoti to doosre options.” |
| MongoDB/Mongoose over SQL | “File metadata aur JS objects handle karna convenient; SQL bhi suitable, complex relations/reporting me evaluate karta.” |
| Cloudinary over disk/S3 | “Managed upload/delete integration easy thi. Disk ko persistence/scaling plan chahiye; private delivery ke liye S3 ya Cloudinary private access evaluate karunga.” |
| Multer over JSON upload | “Multipart file request handle karta hai; browser → backend → Cloudinary flow hai, local disk save nahi.” |
| JWT over server sessions | “Session record bina token verify hota hai; instant logout/revoke chahiye to session/revocation state useful.” |
| bcrypt over plain/SHA password | “Password matching ke liye slow, salted hash; encryption se password recover karna goal nahi.” |
| Context over Redux | “Shared user/file state chhoti thi; complex shared state me Redux evaluate karta.” |
| REST/Axios over alternatives | “Simple request-response APIs aur common URL convenient; fetch bhi valid, live updates ke bina WebSocket zaruri nahi.” |
| QR over OTP/attachment | “Shop par scan convenient; QR apne aap security nahi deta. Backend `qrcode` generate karta hai.” |

**Corrections:** GridFS valid file storage hai. JWT token hai, cookie storage/transport ka tareeka—direct alternatives nahi. GSAP sirf animations ke liye hai.

### 13.5 Remaining gaps — Updated list

| Current scope | Improvement |
|---|---|
| API expiry works; owner-triggered physical cleanup | Worker + persistent retries + startup recovery |
| Plain fileId link + logged-in recipient | Signed/random scoped access capability; private storage |
| Original upload + DB + QR save not transactional across providers | Compensating cleanup; preserve IDs on partial failure |
| Auth user refresh/new-tab restore fixed; fileId state memory-only | Better owner document navigation/status recovery |
| Signup no auto-login, signup toast mismatch, registration hash response | Consistent signup/login/error UX + safe fields |
| Image popup and extension allowlist | PDF/Word viewer, deep content checks, malware scanning |
| Owner ref mismatch, no QR fileId uniqueness constraint | Schema/index hardening with migration plan |
| 31 regression tests; external operations mocked | CI, actual Mongo/cloud race/failure tests, browser/load tests |

**Already fixed:** second QR cloud upload, expiry display/delete wait, owner accessed status, used-link replay, print reload logout, missing global toast host aur DB URI logging. CORS ab broad origin reflection ke bajaye configured frontend origin use karta hai. Inhe pending mat bolo.

### 13.6 Essential cross-questions

| Sawaal | Easy answer |
|---|---|
| Authentication vs authorization? | Identity vs which operation/document you may access. |
| MongoDB + Cloudinary? | DB stores file/QR state; Cloudinary stores original document. |
| Multipart field? | FormData field name `file`; Multer streams upload. |
| JWT encrypted/revoked? | Signed, not encrypted. Client logout doesn't revoke a copied token. |
| Two requests together? | Atomic consumedAt claim gives one successful byte response. |
| Used mark + response lost? | Still consumed; new upload may be required. |
| One API response = one physical print? | No; loaded blob copy/screenshots/spooler outside that guarantee. |
| Private delivery? | Recipient gets bytes rather than original URL; origin Cloudinary asset itself is not private yet. |
| TTL index? | None. expiresAt API checks exist; a worker must separately purge cloud files. |
| Why phone login? | LocalStorage token is per browser/origin; laptop login doesn't transfer. |
| Printing automatic after scan? | Scan → link tap → print page → Print Document click; popup/browser support needed. |
| Tests done? | 19 frontend + 12 backend regression tests; DB/cloud mocked, live distributed/load evaluation pending. |

### 13.7 Demo & Troubleshooting

**Deployed demo:** Phone Chrome mein https://kawach-bnpf.onrender.com/login par pehle login → laptop par fresh small PNG/JPG upload → Generate QR → 20s ke andar Lens/Camera link same Chrome mein kholo → owner “Document accessed” dekhe → recipient Print Document. Dialog recipient device par khulega. Reopen rejected; print se pehle loaded page refresh mat karo.

**Same-laptop fallback:** QR ke saath Open print page same target new tab kholta hai. Built-in laptop webcam scanner nahi hai. Popup permissions pehle ready rakho.

**Local phone demo only:** Same Wi-Fi; `ipconfig` se laptop IP; server FRONTEND_URL=http://<IP>:5173, client VITE_BACKEND_API=http://<IP>:8080; frontend `npm run dev -- --host 0.0.0.0`; phone same origin par pehle login. Phone ka localhost phone khud hai.

| Symptom | Check |
|---|---|
| Deployed login 404 | Response “Email is not registerd”/“Invalid Password” ho sakta hai; current controller credential failures ko 404 deta hai. New Atlas DB mein local users auto migrate nahi hote. |
| Phone document unavailable | Phone Chrome login first. Missing/invalid JWT par clear sign-in instruction; expired/used QR needs fresh upload. |
| MongoParseError/startup fails | MONGO_URL value sirf valid mongodb:// or mongodb+srv:// URI; duplicate variable assignment nahi. Atlas credentials/IP access verify. |
| Upload slow/reset | Original cloud upload network-dependent; extra QR upload removed. Check readable upload response; no fixed speed claim. |
| Popup blocked | Allow popup and retry Print Document on the still-loaded page. |
| Cleanup fails | QR remains disabled; owner retry button. Check DB/cloud confirmation, not just a toast. |

**Code to show:** Dashboard → fileRoutes/qrExpiry → GenerateQR → printRoutes/documentDelivery → Print; auth ke liye AuthContext + authRoutes/me + authMiddleware. Deployment: render.yaml + app.js.

**Latest verification:** 19 frontend + 12 backend tests, production build pass. User confirmed deployed phone scan/open flow; no claim of physical printer/load/security audit completion.

---

## 14. Upload Speed aur QR Expiry Fix — 7 December 2026

Implementation notes; core guide bhi current code se reconcile ki gayi hai.

### Ab kya change hua

- **Extra network upload removed:** Original file abhi bhi Cloudinary par upload hoti hai. QR PNG ab backend par data URL banti hai aur MongoDB QR record mein save hoti hai; uske liye separate Cloudinary upload/image fetch nahi hota.
- **20 seconds server par:** First successful owner QR retrieval par MongoDB mein `expiresAt` atomically set hota hai. Re-fetch se deadline reset nahi hoti. Expired QR retrieval aur print API `410` return karte hain.
- **QR turant hide:** Frontend actual deadline se time calculate karta hai; expiry par image pehle hide hoti hai, cloud delete request baad mein complete ho sakti hai. Background tab restore par bhi deadline recheck hoti hai. Progress bar ab 20 seconds ke hisaab se hai.
- **Cleanup errors visible:** Deletion fail hone par QR hidden/expired rehta hai aur retry button milta hai. Backend cloud deletion failure ko success nahi bolta aur retry ke liye DB metadata preserve karta hai. Manual delete bhi cloud request se pehle QR disable karta hai.
- **Upload feedback:** Duplicate uploads/navigation while uploading block hain. Browser upload progress, server-processing message aur readable timeout/network errors milte hain. Cloud upload timeout 30 seconds aur client request timeout 45 seconds hai. Timeout fast successful upload ki guarantee nahi hai.

### Verification actually run

- `cd client` → `npm test`: **19 frontend tests pass** — pending/failed cloud delete, exact timer boundary, background-tab recovery, existing server deadline, duplicate upload prevention aur failed-upload recovery.
- `cd server` → `npm test`: **12 backend tests pass** — QR generation without remote upload, atomic deadline initialization/preservation, expired QR/print rejection aur JSON upload-error handling. Backend tests mock DB/cloud calls; full database integration/load tests nahi hain.
- Frontend production build aur changed frontend files/tests ka targeted ESLint pass. Changed backend route/middleware syntax checks pass.
- Live Cloudinary diagnostic: tiny disposable PNG ~3.3 seconds mein upload hui; diagnostic asset successfully delete kiya. Ye full-app benchmark ya large-file speed guarantee nahi hai.

### Interview mein exact line

> “I removed a redundant Cloudinary upload for QR images, added upload progress and error handling, and enforced a persistent 20-second QR deadline on the backend. The UI hides expired QR codes immediately, independently of cloud deletion latency.”

**Limits abhi bhi yaad rakho:** Single-use retrieval implemented hai (Section 15); AES aur HttpOnly/refresh/revocation session redesign add nahi hua. Print API se pehle se mil chuka public Cloudinary URL expire hone ka guarantee nahi hai. Browser close hone par cleanup ke liye independent worker abhi nahi hai; server expiry new API access reject karti hai, physical cloud purge ki exact deadline guarantee nahi karti. “Zero retention” aur “99% risk reduction” abhi bhi measured/proven claims nahi hain.

**Run updated code:** Backend restart (`cd server`, `npm start`); frontend restart (`cd client`, `npm run dev`). Naya document upload karke QR generate karo. Frontend dependencies kisi aur machine par install karne ke liye `npm install` run karo. Expired QR dobara generate karne ke bajaye new upload use karo.

### Follow-up: Print ke baad apparent logout fix

Print popup pehle `window.opener.location.href` se parent page reload karta tha. JWT localStorage mein tha, lekin React `user` state reset hoti thi, isliye dashboard login page par redirect karta tha. Ye intentional logout feature nahi tha.

- Print dialog close/finish ke baad ab React navigation use hoti hai; parent page full reload nahi hota. One-second forced popup-close timer bhi remove hua; `afterprint` event use hota hai. Print dialog close hona physical printing success ka proof nahi hai.
- New tab/refresh par AuthContext existing token ke saath `GET /api/v1/auth/me` call karke verified user restore karta hai. ProtectedRoute restoration complete hone tak wait karta hai. Endpoint password hash return nahi karta.
- Invalid/expired token backend reject kare to login dobara chahiye. JWT expiry abhi bhi 2 hours hai; new session storage/security redesign nahi hua.
- Verification: **19 frontend + 12 backend tests pass**; production build pass. Isme print ke baad React navigation/token preservation aur new-page session restoration ke regression tests included hain.

## 15. Single-use Document Access — Implemented Follow-up

Single-use implementation ki details; same behavior core architecture/API/Q&A sections mein bhi reflected hai.

**Flow ab:** QR first retrieval se maximum 20 seconds valid hai. Logged-in recipient print page kholta hai; backend original document bytes fetch karta hai. Storage fetch successful hone ke baad MongoDB mein `consumedAt` atomically set hota hai, condition: QR abhi unexpired aur unused ho. Sirf winning request ko document bytes milte hain. Concurrent/repeated requests `410` paati hain. Storage download failure par claim nahi hota, toh remaining validity mein retry possible hai.

**Owner screen:** Owner-only `/api/v1/file/status/:fileId` endpoint ko active QR page roughly har 750ms poll karta hai. Access report hone par QR, clickable link aur countdown hide hote hain; **Document accessed** dikhta hai. Network delay/offline tab mein status display delayed ho sakta hai, lekin backend single-use enforcement independent hai. Access detection par owner page existing delete API se cleanup request karta hai. Cleanup fail ho toh QR disabled rehta hai aur retry option milta hai.

**Recipient screen:** Print API ab reusable Cloudinary URL return nahi karti; document bytes browser ke temporary blob URL mein load hote hain. Is loaded copy ko print kiya ja sakta hai even after the QR is consumed. Popup blocked ho toh loaded page retain hota hai. Reopening/refreshing the consumed link new access nahi deta. Blob URL page unmount par revoke hota hai.

**Important distinctions:** Ye once-only API retrieval hai, physical print count control nahi. Server claim ke baad recipient connection fail ho toh QR consumed reh sakta hai; automatic reset nahi hota. Browser mein mil chuki copy/screenshot/print spooler ko server erase nahi kar sakta. Original cloud asset ko owner-side cleanup request delete karti hai; owner tab closed ho toh independent cleanup worker abhi bhi pending hai. Existing Cloudinary links already obtained before this update are outside the new API's single-use enforcement. AES aur zero-retention guarantee is update ka part nahi hain.

**Verification:** **19 frontend + 12 backend tests pass**, production build pass. Eight simultaneous print HTTP requests ka regression test exactly one successful byte response assert karta hai; storage failure without consumption, owner access status, UI timer/link removal, cleanup-failure behavior, blocked popup aur replay messaging bhi covered hain. DB/cloud operations backend tests mein mocked hain; live multi-instance/MongoDB load test run nahi hua.

**Interview line:** “I enforce single-use document retrieval with an atomic MongoDB claim and server-side expiry. The owner page observes access status and hides the QR immediately after detecting consumption; the recipient receives document bytes rather than a reusable cloud URL.”

Backend restart aur frontend refresh ke baad naya upload use karke demo karo.

## 16. Saare Recent Changes — Short Revision

**Quick summary:** Sections 0–13 current behavior explain karte hain; Sections 14–15 implementation details dete hain.

| Change | Kaise implement kiya / code kahan hai |
|---|---|
| Upload ka extra delay kam | `qrcodeController.js`: QR PNG ko data URL banaya; QR ke liye second Cloudinary upload aur image fetch removed. Original document abhi Cloudinary par hi hai. |
| Upload progress + duplicate block | `Dashboard.jsx`: Axios `onUploadProgress`, uploading state aur in-flight ref. Upload pending ho toh duplicate submit/QR navigation blocked; size limit aur timeout errors visible. |
| Success/failure toast | `main.jsx`: global `Toaster` mount kiya. Dashboard ka success/error toast top-center par 4 seconds dikhta hai aur page change par bhi visible rehta hai. |
| QR ke saath clickable link | QR API `printUrl` return karti hai; `GenerateQR.jsx` ka **Open print page** button new tab kholta hai. Missing response field ke liye current-origin fallback hai. |
| Persistent 20-second expiry | `qrExpiry.js` + QR model: first QR fetch par atomic `expiresAt` set; repeat fetch deadline extend nahi karta. Expired requests ko backend `410` deta hai. |
| Expiry par QR hide | `GenerateQR.jsx`: timestamp-based timer, background-tab recheck aur correct 20-second progress bar. QR pehle hide hota hai; cloud deletion ka wait nahi karta. |
| Once-only access | `printRoutes.js`: storage bytes fetch ke baad unused/unexpired QR par atomic `findOneAndUpdate` se `consumedAt` set. Sirf ek request ko bytes milte hain; concurrent/replay requests reject. |
| Open hote hi owner QR/timer remove | Owner-only status API ko ~750ms poll kiya. Access report par QR/link/timer hide, **Document accessed** show aur cleanup request start. |
| Recipient ko loaded copy | `Print.jsx`: API bytes se temporary blob URL banaya; reusable cloud URL return nahi hota. QR consumed hone ke baad bhi loaded copy print kar sakte hain. Popup blocked ho toh page retain hota hai. |
| Print ke baad false logout fixed | `Print.jsx`: full-page redirect ki jagah React navigation. `AuthContext.jsx` + `/auth/me`: existing JWT verify karke refresh/new tab par user restore; protected route restore hone tak wait karti hai. |
| Cleanup failure handling | QR pehle disable; Cloudinary deletion result verify hota hai. Failure par retry ke liye DB metadata retain aur UI retry button. Already-absent cloud file ka retry idempotent hai. |

**Deployed phone demo:** First login in phone Chrome at https://kawach-bnpf.onrender.com, then generate a fresh QR on the laptop; no shared Wi-Fi requirement for the public URL.

**Current flow:** Login → upload + toast → Generate QR/link → recipient opens within 20s → backend downloads bytes + atomically consumes QR → owner sees **Document accessed**, timer stops → loaded recipient copy prints → owner page requests cleanup. Koi open na kare toh 20s par QR expires aur owner page cleanup request karti hai.

**Local phone demo only:** Same Wi-Fi → server `FRONTEND_URL=http://<laptop-IP>:5173`, client `VITE_BACKEND_API=http://<laptop-IP>:8080` → restart backend, frontend `npm run dev -- --host 0.0.0.0` → phone par isi frontend address mein pehle login → laptop se new upload/QR → Camera/Google Lens scan → **Print Document**. Phone ka `localhost` laptop nahi hai; dialog scanned device par khulta hai. Current popup image printing ke liye hai; PDF/Word printing abhi reliable support nahi hai.

**Verified:** 19 frontend + 12 backend tests pass; production build pass. Tests: `cd client` → `npm test`; `cd server` → `npm test`.

**Resume/interview safe line:** “Implemented server-enforced 20-second QR expiry and atomic single-use document retrieval, with access-status updates, cleanup retry handling, and JWT-based session restoration.”

**Claims ki limit:** JWT abhi localStorage mein hai aur 2h valid hai. Single-use document retrieval physical print count control nahi hai. AES, independent cleanup worker, guaranteed zero retention aur measured 99% risk reduction abhi implemented/proven nahi hain. Owner tab close hone par automatic physical purge guarantee mat bolo.

## 17. Render + Atlas Deployment — One Public URL

**Setup added:** Root `render.yaml` builds React and installs the Express backend. Production Express serves `client/dist`, including direct `/print/:fileId` links. API calls use the same origin; `client/.env.production` clears the local development API address. Render's `RENDER_EXTERNAL_URL` becomes the QR frontend URL automatically. MongoDB must connect before the server starts; `/health` reports DB availability. Connection-string logging removed.

**Render:** Dashboard → New → Blueprint → connect `prince5433/kawach` → select `main` and root `render.yaml`. Choose the free configuration defined in the file. If the repo is not visible, grant Render access to this repo through your GitHub account.

**Secrets to enter in Render (never commit them):**

| Variable | Value |
|---|---|
| `MONGO_URL` | Atlas Drivers connection string, with database `kawach` and a database user's encoded password |
| `CLOUDINARY_CLOUD_NAME` | Existing server `.env` value |
| `CLOUDINARY_API_KEY` | Existing server `.env` value |
| `CLOUDINARY_API_SECRET` | Existing server `.env` value |
| `JWT_SECRET` | Blueprint generates a random value automatically |

`NODE_ENV=production` and Node 22 are configured. Do not add laptop-IP `FRONTEND_URL` or `VITE_BACKEND_API` to this one-origin deployment. Cloudinary credentials stay on the backend. Local `.env` files are not uploaded.

**Atlas:** Use an existing/new free cluster; create a database user with read/write access to `kawach`, copy the Drivers URI, and allow the Render service's outbound IP ranges under Atlas network access. Render lists outbound addresses in service connectivity information. Also allow your own IP only if you need local access. Atlas account login and database user credentials are separate. Existing local users/documents are not automatically migrated; create a demo account on the deployed site.

**Manual Render settings if not using Blueprint:** Repository root directory blank; runtime Node; build `npm ci --prefix server --legacy-peer-deps && npm ci --prefix client --include=dev && npm run build --prefix client`; start `npm start --prefix server`; health path `/health`. Supply the same environment variables and a long random `JWT_SECRET` yourself.

**Verify once live:** Visit Render HTTPS homepage and `/health` → signup/login → small JPG/PNG upload → generate fresh QR → phone browser first login at the same HTTPS origin → scan/open within 20s → print button. Confirm owner sees **Document accessed** and reopening is rejected. Old localhost/IP QRs do not change.

**Interview demo:** Render free web services spin down after 15 minutes without incoming traffic, so open the site before the demo and wait for it to wake up. The 20-second QR window starts only when you generate/retrieve the QR. Official references: [Render free service behavior](https://render.com/docs/free), [Render environment variables](https://render.com/docs/environment-variables), [Atlas connection setup](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/).

**Deployment validation:** 19 frontend + 12 backend tests pass; production build passes. The deployment regression test covers homepage/login/direct QR routes and ensures missing API/assets return 404 instead of React HTML. Deployment is https://kawach-bnpf.onrender.com; user confirmed the phone scan/open flow after phone login. Test passes do not prove physical printing, load capacity or guaranteed retention.

**Phone login follow-up:** Laptop ka JWT phone mein transfer nahi hota. Google Lens se khola gaya page same phone/browser origin mein login chahta hai. Missing/invalid token par print page ab generic connection error ke bajaye **Sign in to open this document** aur sign-in button dikhata hai. Pehle phone par login, phir owner se fresh QR generate/scan karo; login karne se old QR ki 20-second validity reset nahi hoti. Current validation: 19 frontend + 12 backend tests pass, build pass.
