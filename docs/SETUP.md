# Connecting the app

The Supabase project is `vthiudykafqempxvtxyl` (Frankfurt). Its address and publishable key are in
`mobile/src/supabase.ts`. The migrations up to `20261225190000_save_changes_only.sql` were run on it
by 2026-12-26, through the SQL editor.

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

1. **[Google AI Studio](https://aistudio.google.com/apikey):** create an API key. On the free plan Google may use what it is
   sent, receipts included, to improve its products. With billing turned on for the key's project it doesn't, and each
   receipt costs a little.
2. **Supabase, Edge Functions, Secrets:** add the key as `GEMINI_API_KEY`.
3. **Supabase:** run `20261224234000_receipts.sql`, after the migrations before it.
4. **Supabase, Edge Functions:** deploy a function named `read-receipt` from `supabase/functions/read-receipt/index.ts`,
   and leave *Verify JWT* on. The app offers to photograph a receipt once the function has a key.

## Builds and previews

Expo's free plan has a limited number of builds, so nothing is built by itself.

- **Preview in Expo Go:** at expo.dev, Workflows, Run workflow, `preview.yml`. Only when someone asks for one.
- **TestFlight:** at expo.dev, Workflows, Run workflow, `testflight.yml`, on the branch to build. Only when the owner asks
  for one. The signing and the App Store Connect API key are saved at Expo, and the app's number is in `mobile/eas.json`,
  so nobody has to sign in. From a computer, in `mobile`, the same is
  `npx eas-cli@latest build --platform ios --profile production --auto-submit`, which builds the copy on that computer. To
  run the workflow from there, `git fetch` first and give `workflow:run --ref` the full number of the commit: a branch's
  name means the computer's own copy of it. Check the commit the run shows before leaving it. A build that was made but
  not sent goes out with `npx eas-cli@latest submit --platform ios --profile production --id <build>`, without another build.
- **A fix without a build:** `npx eas-cli@latest update --channel production --environment production` reaches the phones that
  have the TestFlight version. Only for changes in the code: after a package with native parts was added, an update would
  break the installed app, and a new build is needed.
