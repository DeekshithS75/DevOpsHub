export interface VercelAccount {
  id: string;
  username: string;
  name: string | null;
  email: string | null;
}

interface VercelUserResponse {
  user: {
    id: string;
    username: string;
    name?: string | null;
    email?: string | null;
  };
}

export async function validateVercelToken(
  token: string,
): Promise<VercelAccount> {
  const response = await fetch("https://api.vercel.com/v2/user", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    cache: "no-store",
  });

  if (!response.ok) {
    if (response.status === 401) {
      throw new Error("Invalid Vercel access token");
    }

    throw new Error("Failed to validate Vercel access token");
  }

  const data = (await response.json()) as VercelUserResponse;

  return {
    id: data.user.id,
    username: data.user.username,
    name: data.user.name ?? null,
    email: data.user.email ?? null,
  };
}
