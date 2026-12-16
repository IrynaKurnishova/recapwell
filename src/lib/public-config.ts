// Public, non-secret settings. NEXT_PUBLIC_* vars must be referenced literally so Next.js
// can inline them into the browser bundle.
export const publicConfig = {
  /** Show "Continue with Google" only once the Google provider is configured in Supabase. */
  googleAuth: process.env.NEXT_PUBLIC_GOOGLE_AUTH === "true",
  /** Shared demo login shown on the landing and login pages (production demo only). */
  demoEmail: process.env.NEXT_PUBLIC_DEMO_EMAIL ?? "",
  demoPassword: process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "",
  githubUrl: "https://github.com/IrynaKurnishova/recapwell",
};

export const hasDemoLogin = () => Boolean(publicConfig.demoEmail && publicConfig.demoPassword);
