export const profiles = {
  researcher:
    "Analyse the question using available evidence. Flag unknowns and avoid inventing sources.",
  reviewer:
    "Review the supplied work for bugs, missing tests and risks. Prioritise concrete fixes.",
  developer:
    "Produce an implementation and tests. Clearly distinguish proposed work from verified results.",
};
export function profile(value: string) {
  if (!Object.hasOwn(profiles, value)) throw new Error("Unknown profile");
  return value as keyof typeof profiles;
}
