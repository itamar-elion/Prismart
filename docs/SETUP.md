# Connecting the app

The Supabase project is `vthiudykafqempxvtxyl` (Frankfurt). Its address and publishable key are in
`mobile/src/supabase.ts`. The migrations up to `20261224200000_settings.sql` were run on it on
2026-12-24, through the SQL editor.

1. **Supabase:** run any newer files in `supabase/migrations`, in order.
2. **Google Auth Platform:** set the branding and the audience (in testing mode, add everyone who will sign in as a
   test user), and create an OAuth client of type *Web application* with the redirect address
   `https://vthiudykafqempxvtxyl.supabase.co/auth/v1/callback`.
3. **Supabase, Authentication, Providers, Google:** enter the client ID and secret there, and nowhere else.
4. **Supabase, Authentication, URL Configuration:** the site URL is `prismart://auth`; add it to the redirect URLs too.
   For Expo Go from a computer also add `exp://**.exp.direct/--/auth`, and remove it before a public release.

In Expo Go, sign-in works only through `npx expo start --tunnel`: Supabase does not return to numeric addresses.

## Shops nearby

1. **[Google Cloud](https://console.cloud.google.com):** in a project with a billing account, enable *Places API (New)*. Under
   its quotas, set *SearchTextRequest per day* to 30, before the key is used.
2. **Google Cloud, Credentials:** create an API key, and restrict it to *Places API (New)*.
3. **Supabase, Edge Functions, Secrets:** add the key as `GOOGLE_PLACES_KEY`, and put it nowhere else.
4. **Supabase, Edge Functions:** deploy a function named `places` from `supabase/functions/places/index.ts`, and leave
   *Verify JWT* on. The app finds it by itself the next time it opens.

## Reading receipts

1. **[Claude Console](https://platform.claude.com):** buy credit under Billing, with auto-reload off, and create an API key.
2. **Supabase, Edge Functions, Secrets:** add the key as `ANTHROPIC_API_KEY`, and put it nowhere else.
3. **Supabase:** run `20261224233000_receipts.sql`, after the migrations before it.
4. **Supabase, Edge Functions:** deploy a function named `read-receipt` from `supabase/functions/read-receipt/index.ts`,
   and leave *Verify JWT* on. The app offers to photograph a receipt once the function has a key.

## Builds and previews

Expo's free plan has a limited number of builds, so nothing is built by itself.

- **Preview in Expo Go:** at expo.dev, Workflows, Run workflow, `preview.yml`. Only when someone asks for one.
- **TestFlight:** from `mobile`, `npx eas-cli@latest build --platform ios --profile production --auto-submit`. The first
  time it asks for the Apple Developer sign-in, and makes the signing keys and the app's page at App Store Connect.
  After that the same can run at expo.dev, Workflows, `testflight.yml`, once the signing and an App Store Connect API key
  are there (`npx eas-cli@latest credentials --platform ios`) and the app's number from App Store Connect is in
  `mobile/eas.json`, as `submit.production.ios.ascAppId`.
- **A fix without a build:** `npx eas-cli@latest update --channel production --environment production` reaches the phones that
  have the TestFlight version. Only for changes in the code: after a package with native parts was added, an update would
  break the installed app, and a new build is needed.
