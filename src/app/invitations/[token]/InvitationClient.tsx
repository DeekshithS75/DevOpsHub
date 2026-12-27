"use client";

import { useClerk } from "@clerk/nextjs";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";

type Invitation = {
  email: string;
  organizationName: string;
  organizationSlug: string;
  role: "DEVELOPER" | "VIEWER" | "ADMIN";
  expiresAt: string;
};

type InvitationResponse = { valid: boolean; invitation?: Invitation; message?: string };
type AcceptResponse = { success: boolean; message?: string; organization?: { name: string; slug: string } };

async function readApiResponse(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new Error("Invitation service is currently unavailable. Please try again later.");
  }
}

export default function InvitationClient({ token }: { token: string }) {
  const router = useRouter();
  const { signOut } = useClerk();
  const [invitation, setInvitation] = useState<Invitation | null>(null);
  const [loading, setLoading] = useState(true);
  const [accepting, setAccepting] = useState(false);
  const [error, setError] = useState("");
  const [authRequired, setAuthRequired] = useState(false);
  const [emailMismatch, setEmailMismatch] = useState(false);
  const invitationPath = `/invitations/${encodeURIComponent(token)}`;
  const signInHref = useMemo(() => `/sign-in?redirect_url=${encodeURIComponent(invitationPath)}`, [invitationPath]);
  const signUpHref = useMemo(() => `/sign-up?redirect_url=${encodeURIComponent(invitationPath)}`, [invitationPath]);

  useEffect(() => {
    const controller = new AbortController();
    async function fetchInvitation() {
      try {
        setLoading(true);
        setError("");
        const response = await fetch(`/api/invitations/${encodeURIComponent(token)}`, { signal: controller.signal, cache: "no-store" });
        const data: InvitationResponse = await readApiResponse(response);
        if (!response.ok || !data.valid || !data.invitation) throw new Error(data.message || "This invitation is unavailable.");
        setInvitation(data.invitation);
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return;
        setError(cause instanceof Error ? cause.message : "Unable to load invitation.");
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void fetchInvitation();
    return () => controller.abort();
  }, [token]);

  async function handleAccept() {
    try {
      setAccepting(true);
      setError("");
      setAuthRequired(false);
      setEmailMismatch(false);
      const response = await fetch(`/api/invitations/${encodeURIComponent(token)}/accept`, { method: "POST" });
      const data: AcceptResponse = await readApiResponse(response);
      if (!response.ok || !data.success || !data.organization?.slug) {
        const message = data.message || "Unable to accept invitation.";
        setAuthRequired(response.status === 401);
        setEmailMismatch(response.status === 403 && message.toLowerCase().includes("does not match"));
        throw new Error(message);
      }
      router.push(`/dashboard/${encodeURIComponent(data.organization.slug)}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to accept invitation.");
    } finally {
      setAccepting(false);
    }
  }

  if (loading) return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4"><p className="text-gray-600">Loading invitation…</p></main>;

  if (!invitation) {
    const unavailableTitle = error.toLowerCase().includes("expired") ? "Invitation expired" : error.toLowerCase().includes("revoked") ? "Invitation revoked" : "Invitation unavailable";
    return <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4"><div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm"><h1 className="text-2xl font-bold text-gray-900">{unavailableTitle}</h1><p role="alert" className="mt-3 text-sm text-red-700">{error}</p><Link href="/" className="mt-6 inline-block font-medium text-blue-600 hover:underline">Return to DevOpsHub</Link></div></main>;
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-50 px-4 py-12">
      <div className="w-full max-w-md rounded-2xl border border-gray-200 bg-white p-8 shadow-sm">
        <div className="mb-6 text-center"><h1 className="text-2xl font-bold text-gray-900">You’re invited!</h1><p className="mt-2 text-sm text-gray-500">You’ve been invited to join an organization on DevOpsHub.</p></div>
        <div className="space-y-4 rounded-xl bg-gray-50 p-5">
          <Info label="Organization" value={invitation.organizationName} />
          <Info label="Invitation email" value={invitation.email} />
          <Info label="Assigned role" value={invitation.role} />
          <Info label="Expires on" value={new Date(invitation.expiresAt).toLocaleDateString()} />
        </div>

        {error && <p role="alert" className="mt-4 rounded-lg bg-red-50 p-3 text-center text-sm text-red-700">{error}</p>}
        {authRequired && <div className="mt-4 flex justify-center gap-4 text-sm"><Link href={signInHref} className="font-medium text-blue-600 hover:underline">Sign in</Link><Link href={signUpHref} className="font-medium text-blue-600 hover:underline">Create account</Link></div>}
        {emailMismatch && <button type="button" onClick={() => void signOut({ redirectUrl: signInHref })} className="mt-4 w-full rounded-lg border border-blue-600 px-4 py-3 font-semibold text-blue-700 hover:bg-blue-50">Switch account and sign in as {invitation.email}</button>}

        <button type="button" onClick={() => void handleAccept()} disabled={accepting} className="mt-6 w-full rounded-lg bg-blue-600 px-4 py-3 font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50">{accepting ? "Accepting invitation…" : "Accept Invitation"}</button>
        <p className="mt-5 text-center text-sm text-gray-500">Need a different account? <Link href={signInHref} className="font-medium text-blue-600 hover:underline">Sign in</Link> or <Link href={signUpHref} className="font-medium text-blue-600 hover:underline">create an account</Link>.</p>
      </div>
    </main>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return <div><p className="text-xs font-medium uppercase text-gray-500">{label}</p><p className="mt-1 font-semibold text-gray-900">{value}</p></div>;
}
