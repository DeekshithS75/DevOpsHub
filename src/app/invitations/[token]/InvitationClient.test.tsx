import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import InvitationClient from "./InvitationClient";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  signOut: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("@clerk/nextjs", () => ({
  useClerk: () => ({ signOut: mocks.signOut }),
}));

const token = "a".repeat(64);
const invitation = {
  email: "invitee@example.test",
  organizationName: "Acme",
  organizationSlug: "acme",
  role: "DEVELOPER" as const,
  expiresAt: "2027-01-01T00:00:00.000Z",
};

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function mockInvitationLoad() {
  const fetchMock = vi.fn().mockResolvedValueOnce(jsonResponse({ success: true, valid: true, invitation }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("InvitationClient", () => {
  beforeEach(() => {
    mocks.push.mockReset();
    mocks.signOut.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("preserves the invitation token in both sign-in and sign-up links", async () => {
    mockInvitationLoad();
    render(<InvitationClient token={token} />);
    await screen.findByText("Acme");

    const expectedReturn = encodeURIComponent(`/invitations/${token}`);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/sign-in?redirect_url=${expectedReturn}`);
    expect(screen.getByRole("link", { name: "create an account" })).toHaveAttribute("href", `/sign-up?redirect_url=${expectedReturn}`);
  });

  it("offers sign-in and sign-up when acceptance requires authentication", async () => {
    const fetchMock = mockInvitationLoad();
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, message: "Authentication required" }, 401));
    render(<InvitationClient token={token} />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Accept Invitation" }));

    expect(await screen.findByRole("link", { name: "Create account" })).toHaveAttribute("href", `/sign-up?redirect_url=${encodeURIComponent(`/invitations/${token}`)}`);
    expect(screen.getAllByRole("link", { name: "Sign in" })[0]).toHaveAttribute("href", `/sign-in?redirect_url=${encodeURIComponent(`/invitations/${token}`)}`);
  });

  it("offers account switching when the verified email does not match", async () => {
    const fetchMock = mockInvitationLoad();
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: false, message: "Your verified email does not match the invited email address" }, 403));
    render(<InvitationClient token={token} />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Accept Invitation" }));

    const switchButton = await screen.findByRole("button", { name: "Switch account and sign in as invitee@example.test" });
    fireEvent.click(switchButton);
    await waitFor(() => expect(mocks.signOut).toHaveBeenCalledWith({ redirectUrl: `/sign-in?redirect_url=${encodeURIComponent(`/invitations/${token}`)}` }));
  });

  it("accepts an invitation for an authenticated invitee and opens the organization", async () => {
    const fetchMock = mockInvitationLoad();
    fetchMock.mockResolvedValueOnce(jsonResponse({ success: true, organization: { name: "Acme", slug: "acme" } }));
    render(<InvitationClient token={token} />);
    await screen.findByText("Acme");
    fireEvent.click(screen.getByRole("button", { name: "Accept Invitation" }));

    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/dashboard/acme"));
    expect(fetchMock).toHaveBeenLastCalledWith(`/api/invitations/${token}/accept`, { method: "POST" });
  });

  it.each([
    ["Invitation expired", "Invitation has expired", 410],
    ["Invitation revoked", "Invitation is revoked", 409],
  ])("shows the unavailable state for %s", async (heading, message, status) => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(jsonResponse({ success: false, valid: false, message }, status)));
    render(<InvitationClient token={token} />);

    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(message);
  });
});
