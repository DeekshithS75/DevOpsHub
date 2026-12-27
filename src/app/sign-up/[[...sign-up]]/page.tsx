import { SignUp } from "@clerk/nextjs";
import { Suspense } from "react";

type SignUpPageProps = {
  searchParams: Promise<{ redirect_url?: string | string[] }>;
};

function getInvitationReturnUrl(value: string | string[] | undefined) {
  const candidate = Array.isArray(value) ? value[0] : value;
  return candidate && /^\/invitations\/[a-f0-9]{64}$/i.test(candidate)
    ? candidate
    : undefined;
}

async function SignUpContent({ searchParams }: SignUpPageProps) {
  const redirectUrl = getInvitationReturnUrl((await searchParams).redirect_url);
  const signInUrl = redirectUrl
    ? `/sign-in?redirect_url=${encodeURIComponent(redirectUrl)}`
    : undefined;

  return <SignUp forceRedirectUrl={redirectUrl} signInUrl={signInUrl} />;
}

export default function SignUpPage({ searchParams }: SignUpPageProps) {
  return (
    <div className="flex min-h-screen items-center justify-center">
      <Suspense fallback={<p className="text-sm text-gray-500">Loading sign up…</p>}>
        <SignUpContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
