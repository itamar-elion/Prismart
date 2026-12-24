# Connecting the app

Without these the app still opens, with a list kept only on that phone.

1. **Supabase:** create a project and run the files in `supabase/migrations`, in order.
2. **Google Auth Platform:** set the branding and the audience (in testing mode, add everyone who will sign in as a
   test user), and create an OAuth client of type *Web application* with the redirect address
   `https://<project-ref>.supabase.co/auth/v1/callback`.
3. **Supabase, Authentication, Providers, Google:** enter the client ID and secret there, and nowhere else.
4. **Supabase, Authentication, URL Configuration:** the site URL is `prismart://auth`; add it to the redirect URLs too.
   For Expo Go from a computer also add `exp://**.exp.direct/--/auth`, and remove it before a public release.
5. **The app:** put the project's URL and publishable key in `mobile/.env.local`; the names are in `mobile/.env.example`.

In Expo Go, sign-in works only through `npx expo start --tunnel`: Supabase does not return to numeric addresses.

## Preview builds

Every push to `dev` publishes a preview that opens in Expo Go (`mobile/.eas/workflows/preview.yml`). Its link is on the
project's Updates page at expo.dev. Expo runs it through its GitHub App, with the base directory set to `mobile`.

An app to install instead: from `mobile`, `npx eas-cli@latest build --profile preview --platform android` makes an APK.
An iPhone build needs a paid Apple Developer account and the phone registered with `eas device:create`.
