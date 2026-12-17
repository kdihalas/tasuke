export function hostEnv() {
  return Object.fromEntries(
    [
      "PATH",
      "HOME",
      "XDG_RUNTIME_DIR",
      "DOCKER_HOST",
      "DOCKER_CONFIG",
      "USER",
      "TMPDIR",
    ].flatMap((k) => (process.env[k] ? [[k, process.env[k]!]] : [])),
  );
}
export function secret(key: string) {
  const value = process.env[key];
  if (!value) throw new Error("Missing " + key);
  return value;
}
