import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TeamContent from "./TeamContent";

type Role = "OWNER" | "ADMIN" | "DEVELOPER" | "VIEWER";

const members = [
  { id: "owner-1", role: "OWNER", joinedAt: "2026-01-01T00:00:00.000Z", user: { name: "Olivia Owner", email: "owner@example.test" } },
  { id: "admin-1", role: "ADMIN", joinedAt: "2026-01-02T00:00:00.000Z", user: { name: "Avery Admin", email: "admin@example.test" } },
  { id: "developer-1", role: "DEVELOPER", joinedAt: "2026-01-03T00:00:00.000Z", user: { name: "Devin Developer", email: "developer@example.test" } },
  { id: "viewer-1", role: "VIEWER", joinedAt: "2026-01-04T00:00:00.000Z", user: { name: "Val Viewer", email: "viewer@example.test" } },
] as const;

function jsonResponse(data: unknown, status = 200) {
  return Promise.resolve(new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  }));
}

function setupTeam(role: Role) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes("/members/") && init?.method === "PATCH") {
      return jsonResponse({ success: true, message: "Member role updated successfully", member: members[2] });
    }
    if (url.includes("/members/") && init?.method === "DELETE") {
      return jsonResponse({ success: true, message: "Member removed successfully" });
    }
    if (url.endsWith("/members")) {
      return jsonResponse({ success: true, members, currentUserRole: role });
    }
    if (url.endsWith("/invitations") && init?.method === "POST") {
      return jsonResponse({ success: true, message: "Invitation sent successfully", invitation: { id: "invite-2", email: "new@example.test", role: "DEVELOPER", status: "PENDING", createdAt: "2026-01-04T00:00:00.000Z", expiresAt: "2026-01-11T00:00:00.000Z" } }, 201);
    }
    if (url.endsWith("/invitations/invite-1") && init?.method === "DELETE") {
      return jsonResponse({ success: true, message: "Invitation revoked successfully" });
    }
    if (url.endsWith("/invitations")) {
      return jsonResponse({ success: true, invitations: [{ id: "invite-1", email: "pending@example.test", role: "VIEWER", status: "PENDING", createdAt: "2026-01-04T00:00:00.000Z", expiresAt: "2026-01-11T00:00:00.000Z" }] });
    }
    return jsonResponse({ success: false, message: "Unexpected request" }, 500);
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

describe("TeamContent role-aware interface", () => {
  beforeEach(() => {
    vi.stubGlobal("confirm", vi.fn(() => true));
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it.each([
    ["OWNER", true, ["Admin", "Developer", "Viewer"], 3],
    ["ADMIN", true, ["Developer", "Viewer"], 2],
    ["DEVELOPER", false, [], 0],
    ["VIEWER", false, [], 0],
  ] as const)("shows the correct controls for %s", async (role, canManage, allowedInviteRoles, removeCount) => {
    const fetchMock = setupTeam(role);
    render(<TeamContent slug="acme" />);

    expect(await screen.findByText("Olivia Owner")).toBeInTheDocument();
    expect(screen.getByText("Avery Admin")).toBeInTheDocument();
    expect(screen.getByText("Devin Developer")).toBeInTheDocument();

    if (!canManage) {
      expect(screen.queryByText("Pending Invitations")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Send Invitation" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Remove" })).not.toBeInTheDocument();
      expect(screen.queryByLabelText(/Change role for/)).not.toBeInTheDocument();
      expect(fetchMock.mock.calls.some(([url]) => String(url).endsWith("/invitations"))).toBe(false);
      return;
    }

    expect(screen.getByRole("heading", { name: "Pending Invitations" })).toBeInTheDocument();
    const inviteRoleSelect = screen.getByLabelText("Select Role");
    for (const inviteRole of ["Admin", "Developer", "Viewer"]) {
      const option = within(inviteRoleSelect).queryByRole("option", { name: inviteRole });
      if (allowedInviteRoles.includes(inviteRole as never)) expect(option).toBeInTheDocument();
      else expect(option).not.toBeInTheDocument();
    }
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(removeCount);
    expect(screen.queryByLabelText("Change role for Olivia Owner")).not.toBeInTheDocument();
    if (role === "ADMIN") expect(screen.queryByLabelText("Change role for Avery Admin")).not.toBeInTheDocument();
  });

  it("sends an allowed invitation and refreshes the invitation list", async () => {
    const fetchMock = setupTeam("OWNER");
    render(<TeamContent slug="acme" />);
    await screen.findByText("Olivia Owner");

    fireEvent.change(screen.getByLabelText("Email Address"), { target: { value: "new@example.test" } });
    fireEvent.click(screen.getByRole("button", { name: "Send Invitation" }));

    await screen.findByText("Invitation sent successfully");
    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/acme/invitations", expect.objectContaining({ method: "POST" }));
    expect(fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/members") && !init?.method)).toHaveLength(2);
  });

  it("confirms a member removal, calls DELETE, and reloads members", async () => {
    const fetchMock = setupTeam("OWNER");
    render(<TeamContent slug="acme" />);
    await screen.findByText("Olivia Owner");
    const removeButtons = screen.getAllByRole("button", { name: "Remove" });
    fireEvent.click(removeButtons[0]);

    await screen.findByText("Member removed successfully");
    expect(window.confirm).toHaveBeenCalledWith("Remove Avery Admin from this organization?");
    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/acme/members/admin-1", { method: "DELETE" });
  });

  it("confirms invitation revocation, calls DELETE, and reloads invitations", async () => {
    const fetchMock = setupTeam("OWNER");
    render(<TeamContent slug="acme" />);
    await screen.findByText("pending@example.test");
    fireEvent.click(screen.getByRole("button", { name: "Revoke Invitation" }));

    await screen.findByText("Invitation revoked successfully");
    expect(window.confirm).toHaveBeenCalledWith("Revoke the invitation sent to pending@example.test?");
    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/acme/invitations/invite-1", { method: "DELETE" });
    expect(fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/invitations") && !init?.method)).toHaveLength(2);
  });

  it("shows a forbidden response when a manager can no longer view invitations", async () => {
    vi.stubGlobal("fetch", vi.fn((input: RequestInfo | URL) => {
      if (String(input).endsWith("/members")) return jsonResponse({ success: true, members, currentUserRole: "ADMIN" });
      return jsonResponse({ success: false, message: "You do not have permission to view invitations" }, 403);
    }));
    render(<TeamContent slug="acme" />);

    expect(await screen.findByRole("alert")).toHaveTextContent("You do not have permission to view invitations");
    expect(screen.getByText("Olivia Owner")).toBeInTheDocument();
  });

  it("updates an allowed member role and reloads the team", async () => {
    const fetchMock = setupTeam("ADMIN");
    render(<TeamContent slug="acme" />);
    await screen.findByText("Olivia Owner");

    fireEvent.change(screen.getByLabelText("Change role for Devin Developer"), { target: { value: "VIEWER" } });

    await screen.findByText("Member role updated successfully");
    expect(fetchMock).toHaveBeenCalledWith("/api/organizations/acme/members/developer-1", expect.objectContaining({ method: "PATCH", body: JSON.stringify({ role: "VIEWER" }) }));
    expect(fetchMock.mock.calls.filter(([url, init]) => String(url).endsWith("/members") && !init?.method)).toHaveLength(2);
  });
});
