export function generateWorkspaceSlug(email: string, userId: string): string {
    const localPart = email.split("@")[0] ?? "user"

    const base = localPart
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 30)

    const suffix = userId.toString().slice(-6)

    return `${base}-${suffix}`
}
