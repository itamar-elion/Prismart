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

## Builds and previews

Expo's free plan has a limited number of builds, so nothing is built by itself.

- **Preview in Expo Go:** at expo.dev, Workflows, Run workflow, `preview.yml`. Only when someone asks for one.
- **TestFlight:** from `mobile`, `npx eas-cli@latest build --platform ios --profile production --auto-submit`. The first
  time it asks for the Apple Developer sign-in, and makes the signing keys and the app's page at App Store Connect.
