import { prisma } from "@/lib/prisma";
import { getInstallationAccessToken } from "@/lib/github-app";

export type GitHubRepository = {
  id: number;
  name: string;
  fullName: string;
  private: boolean;
  url: string;
  description: string | null;
  defaultBranch: string;
  owner: {
    login: string;
    avatarUrl: string;
  };
};

export type GitHubRepositoriesResult = {
  account: {
    login: string;
    type: string;
  };
  totalRepositories: number;
  repositories: GitHubRepository[];
};

export class GitHubRepositoryError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
  ) {
    super(message);
    this.name = "GitHubRepositoryError";
  }
}

type GitHubApiRepository = {
  id: number;
  name: string;
  full_name: string;
  private: boolean;
  html_url: string;
  description: string | null;
  default_branch: string;
  owner: {
    login: string;
    avatar_url: string;
  };
};

export async function fetchAccessibleGitHubRepositories(
  userId: string,
): Promise<GitHubRepositoriesResult> {
  const connection = await prisma.gitHubConnection.findUnique({
    where: {
      userId,
    },
    select: {
      installationId: true,
      accountLogin: true,
      accountType: true,
    },
  });

  if (!connection) {
    throw new GitHubRepositoryError("GitHub account is not connected", 404);
  }

  const { token } = await getInstallationAccessToken(
    connection.installationId.toString(),
  );

  const repositories: GitHubRepository[] = [];
  let page = 1;

  while (true) {
    const response = await fetch(
      `https://api.github.com/installation/repositories?per_page=100&page=${page}`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          Authorization: `Bearer ${token}`,
          "X-GitHub-Api-Version": "2022-11-28",
        },
        cache: "no-store",
      },
    );

    const data = (await response.json()) as {
      repositories?: GitHubApiRepository[];
    };

    if (!response.ok) {
      throw new GitHubRepositoryError(
        "Unable to fetch GitHub repositories",
        response.status,
      );
    }

    const pageRepositories = data.repositories ?? [];

    repositories.push(
      ...pageRepositories.map((repo) => ({
        id: repo.id,
        name: repo.name,
        fullName: repo.full_name,
        private: repo.private,
        url: repo.html_url,
        description: repo.description,
        defaultBranch: repo.default_branch,
        owner: {
          login: repo.owner.login,
          avatarUrl: repo.owner.avatar_url,
        },
      })),
    );

    if (pageRepositories.length < 100) {
      break;
    }

    page++;
  }

  return {
    account: {
      login: connection.accountLogin,
      type: connection.accountType,
    },
    totalRepositories: repositories.length,
    repositories,
  };
}