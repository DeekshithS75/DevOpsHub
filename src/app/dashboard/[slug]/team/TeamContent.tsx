"use client";

import { useCallback, useEffect, useState } from "react";
import InviteMemberForm from "@/components/organization/InviteMemberForm";

type Role = "OWNER" | "ADMIN" | "DEVELOPER" | "VIEWER";
type AssignableRole = Exclude<Role, "OWNER">;
type Member = { id: string; role: Role; joinedAt: string; user: { name: string | null; email: string } };
type Invitation = { id: string; email: string; role: AssignableRole; status: "PENDING"; createdAt: string; expiresAt: string };
type ApiResult<T> = { success?: boolean; message?: string } & T;

function RoleBadge({ role }: { role: Role }) {
  const styles: Record<Role, string> = {
    OWNER: "bg-purple-100 text-purple-700", ADMIN: "bg-indigo-100 text-indigo-700",
    DEVELOPER: "bg-blue-100 text-blue-700", VIEWER: "bg-gray-100 text-gray-700",
  };
  return <span className={`rounded-full px-3 py-1 text-xs font-semibold ${styles[role]}`}>{role}</span>;
}

async function readResponse<T>(response: Response): Promise<ApiResult<T>> {
  try {
    return await response.json() as ApiResult<T>;
  } catch {
    throw new Error("The server returned an unreadable response. Please try again.");
  }
}

const roleOptions: Record<Role, AssignableRole[]> = {
  OWNER: ["ADMIN", "DEVELOPER", "VIEWER"],
  ADMIN: ["DEVELOPER", "VIEWER"],
  DEVELOPER: [],
  VIEWER: [],
};

export default function TeamContent({ slug }: { slug: string }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [currentRole, setCurrentRole] = useState<Role | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");

  const loadTeam = useCallback(async () => {
    try {
      const membersResponse = await fetch(`/api/organizations/${encodeURIComponent(slug)}/members`, { cache: "no-store" });
      const memberData = await readResponse<{ members: Member[]; currentUserRole: Role }>(membersResponse);
      if (!membersResponse.ok) throw new Error(memberData.message || (membersResponse.status === 401 ? "Please sign in to view this team." : "Unable to load team members."));

      setError("");
      setMembers(memberData.members);
      setCurrentRole(memberData.currentUserRole);

      if (["OWNER", "ADMIN"].includes(memberData.currentUserRole)) {
        const invitationsResponse = await fetch(`/api/organizations/${encodeURIComponent(slug)}/invitations`, { cache: "no-store" });
        const invitationData = await readResponse<{ invitations: Invitation[] }>(invitationsResponse);
        if (!invitationsResponse.ok) throw new Error(invitationData.message || (invitationsResponse.status === 401 ? "Please sign in to view invitations." : invitationsResponse.status === 403 ? "You no longer have permission to view invitations." : "Unable to load invitations."));
        setInvitations(invitationData.invitations);
      } else {
        setInvitations([]);
      }
    } catch (cause) {
      setInvitations([]);
      setError(cause instanceof Error ? cause.message : "Failed to load team data.");
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadTeam(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTeam]);

  async function handleInvite(email: string, role: AssignableRole) {
    const response = await fetch(`/api/organizations/${encodeURIComponent(slug)}/invitations`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, role }),
    });
    const data = await readResponse<{ invitation: Invitation }>(response);
    if (!response.ok) throw new Error(data.message || "Unable to send invitation.");
    setMessage(data.message || "Invitation sent successfully.");
    await loadTeam();
  }

  async function handleRevoke(invitation: Invitation) {
    if (!window.confirm(`Revoke the invitation sent to ${invitation.email}?`)) return;
    setBusyId(invitation.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/organizations/${encodeURIComponent(slug)}/invitations/${encodeURIComponent(invitation.id)}`, { method: "DELETE" });
      const data = await readResponse<Record<string, never>>(response);
      if (!response.ok) throw new Error(data.message || (response.status === 403 ? "You no longer have permission to revoke invitations." : "Unable to revoke invitation."));
      await loadTeam();
      setMessage(data.message || "Invitation revoked successfully.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to revoke invitation.");
    } finally {
      setBusyId("");
    }
  }

  async function handleRoleChange(member: Member, role: AssignableRole) {
    setBusyId(member.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/organizations/${encodeURIComponent(slug)}/members/${encodeURIComponent(member.id)}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ role }),
      });
      const data = await readResponse<{ member: Member }>(response);
      if (!response.ok) throw new Error(data.message || (response.status === 403 ? "You do not have permission to change this member's role." : "Unable to update member role."));
      await loadTeam();
      setMessage(data.message || "Member role updated successfully.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to update member role.");
    } finally {
      setBusyId("");
    }
  }

  async function handleRemove(member: Member) {
    if (!window.confirm(`Remove ${member.user.name || member.user.email} from this organization?`)) return;
    setBusyId(member.id);
    setError("");
    setMessage("");
    try {
      const response = await fetch(`/api/organizations/${encodeURIComponent(slug)}/members/${encodeURIComponent(member.id)}`, { method: "DELETE" });
      const data = await readResponse<Record<string, never>>(response);
      if (!response.ok) throw new Error(data.message || (response.status === 403 ? "You do not have permission to remove this member." : "Unable to remove member."));
      await loadTeam();
      setMessage(data.message || "Member removed successfully.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to remove member.");
    } finally {
      setBusyId("");
    }
  }

  const canManage = currentRole === "OWNER" || currentRole === "ADMIN";
  const filteredMembers = members.filter((member) =>
    `${member.user.name ?? ""} ${member.user.email}`.toLowerCase().includes(search.toLowerCase()),
  );
  const date = (value: string) => new Date(value).toLocaleDateString();

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section>
        <p className="text-sm font-medium text-blue-600">Organization Management</p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">Team Members</h1>
        <p className="mt-2 text-gray-500">Manage your organization members and invitations.</p>
      </section>

      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><button type="button" onClick={() => void loadTeam()} className="font-semibold underline">Retry</button></div>}
      {message && <p role="status" className="text-sm font-medium text-green-700">{message}</p>}

      <section className="grid gap-5 sm:grid-cols-3">
        <Summary label="Total Members" value={members.length} />
        <Summary label="Active Members" value={members.length} color="text-green-600" />
        {canManage && <Summary label="Pending Invitations" value={invitations.length} color="text-yellow-600" />}
      </section>

      {canManage && currentRole && <InviteMemberForm onInvite={handleInvite} allowedRoles={roleOptions[currentRole]} />}

      {canManage && <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 p-6"><h2 className="text-lg font-semibold text-gray-900">Pending Invitations</h2><p className="mt-1 text-sm text-gray-500">Invitations waiting for recipients to accept.</p></div>
        {loading ? <p className="px-6 py-10 text-center text-sm text-gray-500">Loading invitations…</p> : invitations.length === 0 ? <p className="px-6 py-10 text-center text-sm text-gray-500">No pending invitations.</p> : <div className="divide-y divide-gray-100">{invitations.map((invitation) => (
          <div key={invitation.id} className="flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-2"><p className="font-medium text-gray-900">{invitation.email}</p><div className="flex flex-wrap items-center gap-2"><span className="rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-700">{invitation.status}</span><RoleBadge role={invitation.role} /></div><p className="text-xs text-gray-500">Invited: {date(invitation.createdAt)} · Expires: {date(invitation.expiresAt)}</p></div>
            <button type="button" disabled={busyId === invitation.id} onClick={() => void handleRevoke(invitation)} className="self-start text-sm font-medium text-red-600 hover:text-red-800 disabled:opacity-50 sm:self-center">{busyId === invitation.id ? "Revoking…" : "Revoke Invitation"}</button>
          </div>
        ))}</div>}
      </section>}

      <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-4 border-b border-gray-200 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div><h2 className="text-lg font-semibold text-gray-900">Team Members</h2><p className="mt-1 text-sm text-gray-500">Current members of your organization.</p></div>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search members..." aria-label="Search members" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 sm:max-w-xs" />
        </div>
        <div className="overflow-x-auto"><table className="w-full text-left">
          <thead className="bg-gray-50 text-xs uppercase text-gray-500"><tr><th className="px-6 py-4 font-medium">Member</th><th className="px-6 py-4 font-medium">Role</th><th className="px-6 py-4 font-medium">Status</th>{canManage && <th className="px-6 py-4 font-medium">Actions</th>}</tr></thead>
          <tbody className="divide-y divide-gray-100">{loading ? <tr><td colSpan={canManage ? 4 : 3} className="px-6 py-12 text-center text-sm text-gray-500">Loading team members…</td></tr> : filteredMembers.map((member) => {
            const canEditTarget = member.role !== "OWNER" && (currentRole === "OWNER" || (currentRole === "ADMIN" && ["DEVELOPER", "VIEWER"].includes(member.role)));
            const options = !canEditTarget ? [] : roleOptions[currentRole].filter((role) => role !== member.role);
            const canRemove = currentRole === "OWNER" ? member.role !== "OWNER" : currentRole === "ADMIN" && ["DEVELOPER", "VIEWER"].includes(member.role);
            return <tr key={member.id} className="hover:bg-gray-50"><td className="px-6 py-4"><p className="font-medium text-gray-900">{member.user.name || member.user.email}</p><p className="mt-1 text-sm text-gray-500">{member.user.email}</p></td><td className="px-6 py-4"><RoleBadge role={member.role} />{options.length > 0 && <select aria-label={`Change role for ${member.user.name || member.user.email}`} value={member.role} disabled={busyId === member.id} onChange={(event) => void handleRoleChange(member, event.target.value as AssignableRole)} className="ml-3 rounded-md border border-gray-300 px-2 py-1 text-sm"><option value={member.role}>Keep role</option>{options.map((role) => <option key={role} value={role}>{role}</option>)}</select>}</td><td className="px-6 py-4"><span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">ACTIVE</span></td>{canManage && <td className="px-6 py-4">{canRemove && <button type="button" disabled={busyId === member.id} onClick={() => void handleRemove(member)} className="text-sm font-medium text-red-600 hover:text-red-800 disabled:opacity-50">Remove</button>}{!canRemove && <span className="text-sm text-gray-400">—</span>}</td>}</tr>;
          })}{!loading && filteredMembers.length === 0 && <tr><td colSpan={canManage ? 4 : 3} className="px-6 py-12 text-center text-sm text-gray-500">No team members found.</td></tr>}</tbody>
        </table></div>
      </section>
    </div>
  );
}

function Summary({ label, value, color = "text-gray-900" }: { label: string; value: number; color?: string }) {
  return <div className="rounded-xl border border-gray-200 bg-white p-5"><p className="text-sm text-gray-500">{label}</p><p className={`mt-2 text-3xl font-bold ${color}`}>{value}</p></div>;
}
