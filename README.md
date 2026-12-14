# LegalEase Frontend

## Setup

1. Set frontend env:
   - `VITE_API_URL=http://localhost:4000`
2. Install and run:
   ```bash
   npm install
   npm run dev
   ```

Frontend URL: `http://localhost:5173`

This frontend now uses backend MySQL APIs for auth and documents.

The Lawyer Portal review workspace uses FormLift to edit PDF text lines and layout elements. Editor state and completed PDF versions are saved through the authenticated backend document-editor endpoints; edited documents must use the latest saved editor version for approval, while unchanged source PDFs may be approved explicitly without an editor version.
