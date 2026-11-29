# SC-TOP private Google Drive and tutor

The SC-TOP library supports the existing folder/copy mode and an independent, opt-in Google Drive mode. Google Drive is not connected by this release alone.

## One-time Google setup

1. Create or choose a project in Google Cloud Console and enable Google Drive API.
2. Configure Google Auth Platform (External, Testing for a personal project) and add the intended Google account as a test user.
3. Create an OAuth Web application client. Authorized JavaScript origin: `https://sunofy.github.io` (origin only, no `/LearningChinese/` path).
4. Configure only the public OAuth Client ID (`*.apps.googleusercontent.com`) in `window.TOCFL_SUPABASE_CONFIG.googleDriveClientId` or enter it in the SC-TOP Google Drive panel. Never commit a Client Secret or token.
5. On the laptop, open TOCFL → Đề chính thức, connect the Google account, and choose **Tải toàn bộ lên Google Drive**. Approve the explicit upload confirmation. The app creates a private folder and a verified manifest; interrupted uploads can resume without re-uploading identical files. Do not upload via a public sharing link.
6. On iPhone/iPad, sign in to the same Learning Language account, connect the same Google account, and open the Drive library. A short-lived Google browser access token may require another user click after expiry; the library itself remains on Drive.

The app uses Google Drive's `drive.file` scope, so it can access only files created/opened by this application. No bank files are in this repository. The current renderer creates cropped images from original PDFs on demand, including on mobile; original audio and answer metadata are unchanged.

## Tutor and progress

The tutor extracts source text locally, provides Pinyin and available local Vietnamese learning guidance, and optionally calls the authenticated `groq-tocfl-tutor` function for more detailed explanations. The user initiates the AI action; only selected source text and official answer data are sent. The endpoint uses the user's existing encrypted Groq key and retains the official answer. Availability depends on a connected Groq account and quota.

Cloud progress uses `public.sctop_attempt_events` with RLS ownership and append-only unique events. See `supabase/sctop_attempt_events.sql` (already applied to the active project). Guest/local progress is not automatically imported into another account.
