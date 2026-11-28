const url = "http://127.0.0.1:" + (process.env.PORT ?? 3000) + "/health/ready";
try {
  const response = await fetch(url, { signal: AbortSignal.timeout(3500) });
  process.exitCode = response.ok ? 0 : 1;
} catch {
  process.exitCode = 1;
}
