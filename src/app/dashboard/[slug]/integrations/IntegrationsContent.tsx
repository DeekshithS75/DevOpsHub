"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

type Repository = {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  url: string;
  description: string | null;
  defaultBranch: string;
  owner: { login: string; avatarUrl: string };
};

type ApiResult<T> = { success?: boolean; message?: string } & T;
type Connection = { accountLogin: string; accountType: string };

async function readResponse<T>(response: Response): Promise<ApiResult<T>> {
  try {
    return await response.json() as ApiResult<T>;
  } catch {
    throw new Error("The server returned an unreadable response. Please try again.");
  }
}

export default function IntegrationsContent({ slug }: { slug: string }) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [repositories, setRepositories] = useState<Repository[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");
  const [githubNotice, setGithubNotice] = useState<{ kind: "success" | "error"; text: string } | null>(null);

  const loadGitHub = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const connectionResponse = await fetch("/api/github/connection", { cache: "no-store" });
      const connectionData = await readResponse<{ connected: boolean; connection: Connection | null }>(connectionResponse);
      if (!connectionResponse.ok) throw new Error(connectionData.message || "Unable to check your GitHub connection.");
      setConnection(connectionData.connection);

      if (!connectionData.connected) {
        setRepositories([]);
        return;
      }

      const repositoryResponse = await fetch("/api/github/repositories", { cache: "no-store" });
      const repositoryData = await readResponse<{ repositories: Repository[] }>(repositoryResponse);
      if (!repositoryResponse.ok) throw new Error(repositoryData.message || "Unable to load GitHub repositories.");
      setRepositories(repositoryData.repositories);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load GitHub integration.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadGitHub(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadGitHub]);

  useEffect(() => {
    const url = new URL(window.location.href);
    const result = url.searchParams.get("github");
    if (!result) return;

    if (result === "connected") {
      setGithubNotice({ kind: "success", text: "GitHub connected successfully." });
    } else if (result === "error") {
      const messages: Record<string, string> = {
        invalid_state: "GitHub could not verify this installation session. Please start the connection again.",
        invalid_installation: "GitHub returned incomplete installation details. Please try again.",
        verification_failed: "We could not verify the GitHub installation. Please try again.",
        invalid_account: "GitHub returned invalid account details. Please try again.",
        user_sync_failed: "We could not identify your DevOpsHub account. Please sign in again.",
        connection_failed: "GitHub connection failed. Please try again.",
      };
      setGithubNotice({
        kind: "error",
        text: messages[url.searchParams.get("message") ?? ""] || "GitHub connection failed. Please try again.",
      });
    }

    url.searchParams.delete("github");
    url.searchParams.delete("message");
    window.history.replaceState({}, "", `${url.pathname}${url.search}${url.hash}`);
  }, []);

  const filteredRepositories = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return repositories;
    return repositories.filter((repo) =>
      `${repo.fullName} ${repo.description ?? ""}`.toLowerCase().includes(query),
    );
  }, [repositories, search]);

  async function handleConnect() {
    setConnecting(true);
    setError("");
    try {
      const returnPath = `/dashboard/${slug}/integrations`;
      const response = await fetch(`/api/github/install?returnTo=${encodeURIComponent(returnPath)}`, {
        cache: "no-store",
      });
      const data = await readResponse<{ installationUrl?: string }>(response);
      if (!response.ok || !data.installationUrl) {
        if (response.status === 401) {
          window.location.assign(`/sign-in?redirect_url=${encodeURIComponent(returnPath)}`);
          return;
        }
        throw new Error(data.message || "Unable to start GitHub installation.");
      }
      window.location.assign(data.installationUrl);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to start GitHub installation.");
      setConnecting(false);
    }
  }

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section>
        <p className="text-sm font-medium text-blue-600">Workspace Settings</p>
        <h1 className="mt-2 text-3xl font-bold text-gray-900">Integrations</h1>
        <p className="mt-2 text-gray-500">Connect GitHub and choose from the repositories available to your installation.</p>
      </section>

      {githubNotice && <p role={githubNotice.kind === "error" ? "alert" : "status"} className={`rounded-lg p-3 text-sm ${githubNotice.kind === "error" ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{githubNotice.text}</p>}
      {error && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-red-50 p-3 text-sm text-red-700"><span>{error}</span><button type="button" onClick={() => void loadGitHub()} className="font-semibold underline">Retry</button></div>}

      <section className="rounded-xl border border-gray-200 bg-white p-6">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-4">
            <div aria-hidden="true" className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-gray-900 text-xl font-bold text-white">GH</div>
            <div>
              <h2 className="text-lg font-semibold text-gray-900">GitHub</h2>
              {loading && !connection ? <p className="mt-1 text-sm text-gray-500">Checking connection…</p> : connection ? <p className="mt-1 text-sm text-gray-500">Connected to <span className="font-medium text-gray-800">{connection.accountLogin}</span> ({connection.accountType})</p> : <p className="mt-1 text-sm text-gray-500">Connect a GitHub account to browse its repositories.</p>}
            </div>
          </div>
          {connection ? <span className="inline-flex w-fit items-center gap-2 rounded-full bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-700"><span className="h-2 w-2 rounded-full bg-green-500" />Connected</span> : <button type="button" onClick={() => void handleConnect()} disabled={connecting} className="inline-flex w-fit items-center justify-center rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-wait disabled:opacity-60">{connecting ? "Connecting…" : "Connect GitHub"}</button>}
        </div>
      </section>

      {connection && <section className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-4 border-b border-gray-200 p-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-gray-900">Repositories</h2>
            <p className="mt-1 text-sm text-gray-500">{loading ? "Loading repositories…" : `${repositories.length} ${repositories.length === 1 ? "repository" : "repositories"} available`}</p>
          </div>
          <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search repositories…" aria-label="Search repositories" className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-900 outline-none focus:border-blue-500 sm:max-w-xs" />
        </div>
        {loading ? <p className="px-6 py-12 text-center text-sm text-gray-500">Loading repositories…</p> : filteredRepositories.length === 0 ? <div className="px-6 py-12 text-center"><p className="font-medium text-gray-900">{repositories.length ? "No repositories match your search." : "No repositories found."}</p><p className="mt-1 text-sm text-gray-500">{repositories.length ? "Try another search term." : "Update the repositories selected for this GitHub App installation, then refresh."}</p></div> : <div className="divide-y divide-gray-100">
          {filteredRepositories.map((repo) => <article key={repo.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between sm:px-6">
            <div className="flex min-w-0 items-start gap-3">
              <img src={repo.owner.avatarUrl} alt="" className="mt-0.5 h-9 w-9 rounded-full bg-gray-100" />
              <div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><a href={repo.url} target="_blank" rel="noreferrer" className="truncate font-semibold text-gray-900 hover:text-blue-600">{repo.fullName}</a><span className="rounded-full border border-gray-200 px-2 py-0.5 text-xs text-gray-600">{repo.private ? "Private" : "Public"}</span></div><p className="mt-1 line-clamp-2 text-sm text-gray-500">{repo.description || "No description provided."}</p><p className="mt-2 text-xs text-gray-400">Default branch: {repo.defaultBranch}</p></div>
            </div>
            <a href={repo.url} target="_blank" rel="noreferrer" aria-label={`Open ${repo.fullName} on GitHub`} className="shrink-0 text-sm font-semibold text-blue-600 hover:text-blue-800">View on GitHub ↗</a>
          </article>)}
        </div>}
      </section>}
    </div>
  );
}
