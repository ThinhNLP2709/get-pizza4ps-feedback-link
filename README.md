# Pizza 4P's Feedback Link Finder

A small, dependency-free website that finds the feedback link for a delivery order.

## Chrome extension for BO staff

The [Feedback Finder side panel](extension/README.md) searches CSA Order History in a signed-in BO tab. It offers Copy and Open only when the matching Order Detail dialog displays a supported survey link. **An order can have a link in BO's internal records without showing one in the dialog.** In that case the extension reports “Order found · No link shown”.

Load the [extension directory](extension/) directly in Chrome. It runs independently of the public site. The GitHub Pages build excludes the extension.

## Public website

**Website:** https://thinhnlp2709.github.io/get-pizza4ps-feedback-link/

Paste a 24-character order ID or the full Pizza 4P's tracking link, select **Find feedback link**, then copy or open the result. The interface is in English and works on mobile and desktop.

## How it works

The tracking URL (`https://delivery.pizza4ps.com/tracking?orderId=...`) is an **HTML page**, not the JSON API. This app calls the endpoint used by that page:

```text
GET https://api.pizza4ps.com/v2/api/order/history/{orderId}
```

It extracts `feedback.comment`. On September 22, 2026, this endpoint returned `Access-Control-Allow-Origin: *` and worked from a separate browser origin without authentication. This allows the app to run entirely on **GitHub Pages**, without a backend, API key, or public CORS proxy.

The app sends each order ID directly to Pizza 4P's only after you submit the form. It does not save order IDs, responses, or feedback links in browser storage, a database, analytics, or application logs. The upstream API returns other order information; the app only displays the feedback link and discards the rest. The hosting and upstream providers may keep their own access logs. Use order IDs you are authorized to access.

Feedback URLs are displayed exactly as returned, including `http://` when supplied by the upstream service. Only HTTP(S) links on `pizza4ps.com`, its subdomains, or the new feedback host `fb.pizza4ps.io` are accepted. The new host was observed in the official order API on October 28, 2026; existing `.com` links remain supported.

## Run locally

Requires Node.js 22 or newer. No dependency installation is needed.

```sh
npm run dev
```

Open http://127.0.0.1:4173. Use an HTTP server instead of opening `index.html` directly because the app uses JavaScript modules.

```sh
npm test
npm run build
```

The build copies only the website files into `dist/`. Automated tests use synthetic data and do not contact the live API. No real order IDs or responses are included in this repository.

## Deploy to GitHub Pages

1. Push this repository to GitHub with `main` as its default branch.
2. Open **Settings → Pages → Build and deployment**.
3. Set **Source** to **GitHub Actions**.
4. Open **Actions → Test and deploy to GitHub Pages → Run workflow** if the first push happened before Pages was enabled.

Every subsequent push to `main` tests, packages, and deploys the site automatically. Pull requests run the tests and build without deploying. No repository secrets or third-party hosting accounts are needed. Asset paths are relative so the site works under a GitHub project URL.

GitHub's instructions: [Using custom workflows with GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages).

## Service limitations

- The API may omit the feedback link even for delivered orders. The app reports that no link was returned, separately from lookup failures, without assuming the order is incomplete. Check your delivery messages or contact Pizza 4P's if a completed order has no link; the app cannot reconstruct a missing feedback URL from the order ID.
- Requests time out after 15 seconds. Editing the input cancels the previous lookup so an old response cannot overwrite a new result.
- Invalid IDs, missing orders, blocked requests, rate limits, network errors, and invalid responses have separate messages. Copying has a manual fallback when clipboard access is unavailable.
- Pizza 4P's controls this endpoint. If its URL, response format, authentication, or CORS policy changes, this integration may need an update. A static GitHub Pages website cannot override upstream CORS restrictions; a small backend under your control would then be needed. Public CORS proxies are intentionally not used.

This is an independent tool and is not affiliated with Pizza 4P's.
