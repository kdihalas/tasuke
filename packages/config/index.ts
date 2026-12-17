export function field(value: unknown, max = 8000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    throw new Error("Invalid field");
  return value.trim();
}
export function identifier(value: unknown) {
  const id = field(value, 64);
  if (!/^[a-zA-Z0-9_-]+$/.test(id)) throw new Error("Invalid identifier");
  return id;
}
export const enabled = (key: string) => process.env[key] === "1";
