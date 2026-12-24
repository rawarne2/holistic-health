/** The library stores exercise names in lower case ("crunch floor"); show them with a capital first letter. */
export const displayName = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);
