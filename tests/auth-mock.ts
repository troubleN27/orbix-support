// Mock of "@/lib/auth" for Server Action tests: the role comes from the mocked requireUser().
type User = { id: string; role?: string } | null;

export function authMock(requireUser: () => Promise<User> | User) {
  const isGuest = (user: User | undefined) => user?.role === "guest";
  return {
    requireUser: async () => requireUser(),
    isGuest,
    requireAdmin: async () => {
      const user = await requireUser();
      if (!user) return { error: "unauthorized" as const };
      if (isGuest(user)) return { error: "guest_forbidden" as const };
      return { user };
    },
  };
}
