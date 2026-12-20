// Log mínimo a la consola (lo junta `docker compose logs`).
export function logInfo(action: string, message: string): void {
  console.log(`[${new Date().toISOString()}] ${action}: ${message}`);
}

export function logError(action: string, message: string): void {
  console.error(`[${new Date().toISOString()}] ERROR ${action}: ${message}`);
}
