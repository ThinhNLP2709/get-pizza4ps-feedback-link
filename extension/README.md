# Feedback Finder for BO

This Chrome Manifest V3 side panel helps staff find a single order in Pizza 4P’s Back Office. It can copy a survey URL **only when the matching Order Detail dialog displays it**. A link present only in an internal response will not appear. Use this tool only for orders you have permission to access.

## Install

1. Use a desktop Chrome profile with access to BO. Chrome 116 or later is required.
2. If you received a ZIP, extract it into a folder that you can keep on your computer.
3. Open `chrome://extensions`, enable **Developer mode**, and select **Load unpacked**. Choose the folder containing `manifest.json` (the `extension` directory in this repository).
4. Reload the BO tab after installing or updating. Pin **Feedback Finder · BO** from Chrome’s Extensions menu.

## Look up a single order

1. Sign in on [Back Office](https://bo.pizza4ps.com/mms/choose-system) and choose **Delivery System → CSA**. The extension does not handle login.
2. Open **Feedback Finder · BO** from the toolbar. Look for **CSA ready**. Select **Check again** after changing workspaces if necessary.
3. Paste the 24-character order ID or the full HTTPS delivery tracking link. Choose **Find feedback link** and stay on the CSA tab.
4. The panel opens **Order History**, fills the order ID, chooses **Search**, and opens the matching row’s eye icon. It also works when that order is already open.
5. Choose **Copy link** or **Open link** if a single supported link appears. Close the BO dialog before searching for another order.

## Understand the result

| Message | Meaning |
| --- | --- |
| CSA ready | The active tab shows the CSA Order History control. This does not guarantee access to an individual order. |
| Order found · No link shown | BO showed the order but the dialog displayed no supported survey link. This says nothing about the contents of an SMS or the underlying API response. |
| No matching row | Check the order ID and any extra filters in BO. The extension never chooses a different row. |
| Another window is open | Close the current dialog manually, then retry. |
| Offline | Open the correct workspace and refresh the BO tab. If the session expired, sign in through BO. |

## Data and permissions

- The side panel connects to the active tab. Its content script loads only on the BO workplace selector and delivery pages, so it can follow navigation into CSA. Lookup requires the exact BO origin and CSA route.
- It checks the first cell of the result row and the Order Detail heading against the requested ID. It accepts one visible HTTPS `/feedback-delivery/{UUID}` link on `feedback.pizza4ps.com`, `fb.pizza4ps.com`, or `fb.pizza4ps.io`.
- No external service, analytics, request interception, cookies, token access, or saved order history. The extension uses the BO form and leaves the matching dialog open for inspection. BO may log searches normally. The clipboard changes only when you choose **Copy link**.
- Changing the input, closing a successful detail view, or switching tabs clears the result. The tool never sends an SMS or submits feedback.

## Verification

Run `node --test` in the repository root for offline tests using synthetic data. To check the actual extension, use an authorized test order in Chrome and compare the displayed result against the same BO dialog. The in-app browser can verify the BO interface but cannot load an unpacked Chrome extension.
