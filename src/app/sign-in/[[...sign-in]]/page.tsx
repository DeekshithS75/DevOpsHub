import { SignIn } from "@clerk/nextjs";
import { Suspense } from "react";

type SignInPageProps = {
  searchParams: Promise<{ redirect_url?: string | string[] }>;
};

function getSafeReturnUrl(value: string | string[] | undefined) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && (
    /^\/invitations\/[a-f0-9]{64}$/i.test(candidate) ||
    /^\/dashboard\/[^/?#]+(?:\/[^/?#]+)*$/.test(candidate)
  )
    ? candidate
    : undefined;
}

async function SignInContent({ searchParams }: SignInPageProps) {
  const redirectUrl = getSafeReturnUrl((await searchParams).redirect_url);
  const signUpUrl = redirectUrl
    ? `/sign-up?redirect_url=${encodeURIComponent(redirectUrl)}`
    : undefined;

  return <SignIn forceRedirectUrl={redirectUrl} signUpUrl={signUpUrl} />;
}

export default function SignInPage({ searchParams }: SignInPageProps) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Suspense fallback={<p className="text-sm text-gray-500">Loading sign in…</p>}>
        <SignInContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
